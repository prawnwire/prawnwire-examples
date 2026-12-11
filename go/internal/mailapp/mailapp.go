// Package mailapp is the logic the chi and gin apps share: a send route and a
// webhook route. The two apps only add their router and read the raw request
// body; everything that matters (validation, the SDK calls, the signature
// check, what a client may see) lives here.
package mailapp

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log"
	"net/http"
	"net/mail"
	"strings"
	"unicode/utf8"

	"github.com/prawnwire/prawnwire-go"
)

// MaxBody is the most bytes a route reads from a request body.
const MaxBody = 1 << 20

// Service holds what the routes need.
type Service struct {
	Client *prawnwire.Client
	// From is the sender: an address on one of your verified domains.
	From string
	// WebhookSecret is the whsec_ secret of the webhook endpoint. It must not
	// be empty: an empty secret would accept signatures anyone can make.
	WebhookSecret string
}

type sendRequest struct {
	To      string `json:"to"`
	Subject string `json:"subject"`
	Text    string `json:"text"`
}

// Send handles POST /send. body is the raw request body. It returns the HTTP
// status and the JSON document to answer with.
func (s *Service) Send(ctx context.Context, body []byte) (int, any) {
	req, problem := parseSend(body)
	if problem != "" {
		return http.StatusBadRequest, errorBody(problem)
	}

	sent, err := s.Client.Emails.Send(ctx, prawnwire.SendEmailParams{
		From:    s.From,
		To:      []string{req.To},
		Subject: req.Subject,
		Text:    req.Text,
	})
	if err != nil {
		// The detail goes to our log, never to the caller: it can name
		// recipients or domains. The code is enough to look it up.
		var apiErr *prawnwire.Error
		if errors.As(err, &apiErr) {
			log.Printf("send refused: status=%d code=%s", apiErr.Status, apiErr.Code)
		} else {
			log.Printf("send failed: %T", err)
		}
		return http.StatusBadGateway, errorBody("the email could not be sent")
	}
	return http.StatusOK, map[string]string{"messageId": sent.MessageID}
}

// parseSend validates the body of POST /send. It returns a message that is safe
// to show a caller when the body is not acceptable.
func parseSend(body []byte) (sendRequest, string) {
	var req sendRequest
	dec := json.NewDecoder(bytes.NewReader(body))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&req); err != nil || dec.Decode(&struct{}{}) != io.EOF {
		return req, "the body must be one JSON object with to, subject and text"
	}

	req.To = strings.TrimSpace(req.To)
	if addr, err := mail.ParseAddress(req.To); err != nil || addr.Address != req.To || len(req.To) > 254 {
		return req, "to must be one email address"
	}
	if n := utf8.RuneCountInString(req.Subject); n == 0 || n > 200 || strings.ContainsAny(req.Subject, "\r\n") {
		return req, "subject must be 1 to 200 characters on one line"
	}
	if n := len(req.Text); n == 0 || n > 10000 {
		return req, "text must be 1 to 10000 bytes"
	}
	return req, ""
}

// Webhook handles POST /webhook. body must be the raw bytes of the request, not
// a parsed and re-serialised document, and signature is the value of the
// Prawnwire-Signature header.
func (s *Service) Webhook(body []byte, signature string) (int, any) {
	if !prawnwire.VerifyWebhookSignature(body, signature, s.WebhookSecret) {
		return http.StatusUnauthorized, errorBody("invalid signature")
	}

	var event struct {
		ID   string `json:"id"`
		Type string `json:"type"`
		Data struct {
			Detail struct {
				Mailbox   string `json:"mailbox"`
				MessageID string `json:"messageId"`
			} `json:"detail"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &event); err != nil {
		return http.StatusBadRequest, errorBody("the body is not a webhook event")
	}

	switch event.Type {
	case prawnwire.EventMessageReceived:
		log.Printf("event %s: mail arrived in %s (message %s)", event.ID, event.Data.Detail.Mailbox, event.Data.Detail.MessageID)
	default:
		log.Printf("event %s: %s ignored", event.ID, event.Type)
	}
	return http.StatusOK, map[string]bool{"received": true}
}

func errorBody(message string) map[string]string {
	return map[string]string{"error": message}
}
