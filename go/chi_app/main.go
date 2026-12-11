// A chi app with a send route and a webhook route.
//
//	POST /send     {"to": "...", "subject": "...", "text": "..."}
//	POST /webhook  signed Prawnwire events; a bad signature gets a 401
package main

import (
	"encoding/json"
	"io"
	"log"
	"net/http"
	"time"

	"github.com/go-chi/chi/v5"
	"github.com/go-chi/chi/v5/middleware"
	"github.com/prawnwire/prawnwire-examples/go/internal/example"
	"github.com/prawnwire/prawnwire-examples/go/internal/mailapp"
	"github.com/prawnwire/prawnwire-go"
)

func main() {
	svc := &mailapp.Service{
		Client:        example.Client(),
		From:          example.MustEnv("EMAIL_FROM"),
		WebhookSecret: example.MustEnv("PRAWNWIRE_WEBHOOK_SECRET"),
	}

	r := chi.NewRouter()
	r.Use(middleware.Recoverer)

	r.Post("/send", func(w http.ResponseWriter, r *http.Request) {
		body, ok := readBody(w, r)
		if !ok {
			return
		}
		status, out := svc.Send(r.Context(), body)
		writeJSON(w, status, out)
	})

	r.Post("/webhook", func(w http.ResponseWriter, r *http.Request) {
		// Raw bytes: the signature is checked against them, not against a
		// re-encoded document.
		body, ok := readBody(w, r)
		if !ok {
			return
		}
		status, out := svc.Webhook(body, r.Header.Get(prawnwire.SignatureHeader))
		writeJSON(w, status, out)
	})

	srv := &http.Server{Handler: r, ReadHeaderTimeout: 5 * time.Second}
	log.Fatal(srv.Serve(example.Listen()))
}

func readBody(w http.ResponseWriter, r *http.Request) ([]byte, bool) {
	body, err := io.ReadAll(http.MaxBytesReader(w, r.Body, mailapp.MaxBody))
	if err != nil {
		writeJSON(w, http.StatusRequestEntityTooLarge, map[string]string{"error": "the body is too large or unreadable"})
		return nil, false
	}
	return body, true
}

func writeJSON(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}
