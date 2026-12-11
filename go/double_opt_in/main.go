// Double opt-in: the app sends its own confirmation link, and adds the person
// to the newsletter only when they open it.
//
//	POST /subscribe  {"email": "..."}   sends the confirmation email
//	GET  /confirm?token=...             adds the contact, with a consent statement
//
// The link carries a signed token that expires (see token.go), so the app keeps
// no table of pending sign-ups.
package main

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"net/mail"
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/prawnwire/prawnwire-examples/go/internal/example"
	"github.com/prawnwire/prawnwire-go"
)

type app struct {
	client  *prawnwire.Client
	from    string
	secret  []byte
	ttl     time.Duration
	baseURL string
}

func main() {
	client := example.Client()
	ln := example.Listen()

	ttl := time.Hour
	if v := os.Getenv("CONFIRM_TTL_SECONDS"); v != "" {
		seconds, err := strconv.Atoi(v)
		if err != nil {
			log.Fatal("CONFIRM_TTL_SECONDS must be a whole number of seconds")
		}
		ttl = time.Duration(seconds) * time.Second
	}
	baseURL := os.Getenv("APP_URL")
	if baseURL == "" {
		baseURL = "http://localhost:" + portOf(ln.Addr().String())
	}

	a := &app{
		client:  client,
		from:    example.MustEnv("EMAIL_FROM"),
		secret:  []byte(example.MustEnv("CONFIRM_SECRET")),
		ttl:     ttl,
		baseURL: baseURL,
	}

	mux := http.NewServeMux()
	mux.HandleFunc("POST /subscribe", a.subscribe)
	mux.HandleFunc("GET /confirm", a.confirm)
	srv := &http.Server{Handler: mux, ReadHeaderTimeout: 5 * time.Second}
	log.Fatal(srv.Serve(ln))
}

func (a *app) subscribe(w http.ResponseWriter, r *http.Request) {
	var req struct {
		Email string `json:"email"`
	}
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, 4096))
	if err != nil || json.Unmarshal(body, &req) != nil {
		writeJSON(w, http.StatusBadRequest, "send a JSON object with an email")
		return
	}
	email := strings.ToLower(strings.TrimSpace(req.Email))
	if addr, err := mail.ParseAddress(email); err != nil || addr.Address != email || len(email) > 254 {
		writeJSON(w, http.StatusBadRequest, "email must be one email address")
		return
	}

	link := confirmLink(a.baseURL, newToken(a.secret, email, time.Now().Add(a.ttl)))
	_, err = a.client.Emails.Send(r.Context(), prawnwire.SendEmailParams{
		From:    a.from,
		To:      []string{email},
		Subject: "Confirm your subscription",
		Text:    fmt.Sprintf("Open this link to confirm your subscription (it works for %d minutes):\n\n%s\n\nIf you did not ask for this, ignore this email.", int(a.ttl.Minutes()), link),
		HTML:    fmt.Sprintf(`<p>Open this link to confirm your subscription (it works for %d minutes):</p><p><a href="%s">Confirm my subscription</a></p><p>If you did not ask for this, ignore this email.</p>`, int(a.ttl.Minutes()), link),
	})
	if err != nil {
		log.Printf("confirmation email failed: %v", err)
		writeJSON(w, http.StatusBadGateway, "the confirmation email could not be sent")
		return
	}
	// The same answer whoever the address belongs to.
	w.WriteHeader(http.StatusAccepted)
	_, _ = io.WriteString(w, `{"status":"check your inbox"}`+"\n")
}

func (a *app) confirm(w http.ResponseWriter, r *http.Request) {
	email, err := verifyToken(a.secret, r.URL.Query().Get("token"), time.Now())
	if err != nil {
		writeJSON(w, http.StatusBadRequest, "this link is not valid or has expired")
		return
	}

	ctx, cancel := context.WithTimeout(r.Context(), 15*time.Second)
	defer cancel()
	_, err = a.client.Contacts.Upsert(ctx, prawnwire.UpsertContactParams{
		Email: email,
		Tags:  []string{"newsletter"},
		// The record of consent: who agreed, how, and when.
		ConsentStatement: "Confirmed by email link (double opt-in) on " + time.Now().UTC().Format(time.RFC3339),
	})
	if err != nil {
		log.Printf("adding the contact failed: %v", err)
		writeJSON(w, http.StatusBadGateway, "we could not complete your subscription, try the link again later")
		return
	}
	w.Header().Set("Content-Type", "text/plain; charset=utf-8")
	_, _ = io.WriteString(w, "You are subscribed. Thank you!\n")
}

func writeJSON(w http.ResponseWriter, status int, message string) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(map[string]string{"error": message})
}

// portOf returns the port of a "host:port" address.
func portOf(addr string) string {
	return addr[strings.LastIndex(addr, ":")+1:]
}
