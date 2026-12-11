// Inbound: an agent mailbox that answers its mail.
//
// Prawnwire POSTs an agent.message.received event to /webhook when mail arrives
// in an agent mailbox. The handler checks the signature on the raw body, reads
// the message by its id, and replies in the same thread.
//
// Register the endpoint (once) with client.AgentWebhooks.Create and keep the
// secret it returns in PRAWNWIRE_WEBHOOK_SECRET. The key needs the
// agent_mailboxes scope, and the mailbox must be a kept one (it can send).
package main

import (
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"time"

	"github.com/prawnwire/prawnwire-examples/go/internal/example"
	"github.com/prawnwire/prawnwire-go"
)

type event struct {
	ID   string `json:"id"`
	Type string `json:"type"`
	Data struct {
		Detail struct {
			Mailbox   string `json:"mailbox"`
			MessageID string `json:"messageId"`
		} `json:"detail"`
	} `json:"data"`
}

type app struct {
	client *prawnwire.Client
	secret string
}

func main() {
	client := example.Client()
	a := &app{client: client, secret: example.MustEnv("PRAWNWIRE_WEBHOOK_SECRET")}

	mux := http.NewServeMux()
	mux.HandleFunc("POST /webhook", a.webhook)
	srv := &http.Server{Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	log.Fatal(srv.Serve(example.Listen()))
}

func (a *app) webhook(w http.ResponseWriter, r *http.Request) {
	// The signature covers the exact bytes Prawnwire sent, so read the body as
	// bytes and check it before parsing anything.
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 1<<20))
	if err != nil {
		http.Error(w, "unreadable body", http.StatusBadRequest)
		return
	}
	if !prawnwire.VerifyWebhookSignature(body, r.Header.Get(prawnwire.SignatureHeader), a.secret) {
		http.Error(w, "bad signature", http.StatusUnauthorized)
		return
	}

	var ev event
	if err := json.Unmarshal(body, &ev); err != nil {
		http.Error(w, "not an event", http.StatusBadRequest)
		return
	}
	if ev.Type != prawnwire.EventMessageReceived {
		w.WriteHeader(http.StatusOK) // delivered, bounced and so on: nothing to do here
		return
	}

	mailbox, id := ev.Data.Detail.Mailbox, ev.Data.Detail.MessageID
	message, err := a.client.AgentMailboxes.Messages.Get(r.Context(), mailbox, id)
	if err != nil {
		log.Printf("reading message %s failed: %v", id, err)
		// A non-2xx answer makes Prawnwire deliver the event again later.
		http.Error(w, "could not read the message", http.StatusBadGateway)
		return
	}

	// Answer in the same thread. Subject and recipient are filled in from the
	// original message.
	_, err = a.client.AgentMailboxes.Messages.Send(r.Context(), mailbox, prawnwire.SendAgentMessageParams{
		ReplyToMessageID: message.ID,
		Text:             fmt.Sprintf("Thanks for writing. We got your message %q and will get back to you soon.", message.Subject),
	})
	if err != nil {
		log.Printf("replying to message %s failed: %v", id, err)
		http.Error(w, "could not reply", http.StatusBadGateway)
		return
	}
	w.WriteHeader(http.StatusOK)
}
