// A gin app with a send route and a webhook route.
//
//	POST /send     {"to": "...", "subject": "...", "text": "..."}
//	POST /webhook  signed Prawnwire events; a bad signature gets a 401
package main

import (
	"io"
	"log"
	"net/http"
	"time"

	"github.com/gin-gonic/gin"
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

	gin.SetMode(gin.ReleaseMode)
	r := gin.New()
	r.Use(gin.Recovery())

	r.POST("/send", func(c *gin.Context) {
		body, ok := readBody(c)
		if !ok {
			return
		}
		status, out := svc.Send(c.Request.Context(), body)
		c.JSON(status, out)
	})

	r.POST("/webhook", func(c *gin.Context) {
		// Raw bytes: the signature is checked against them, not against a
		// re-encoded document. Do not use c.ShouldBindJSON here.
		body, ok := readBody(c)
		if !ok {
			return
		}
		status, out := svc.Webhook(body, c.GetHeader(prawnwire.SignatureHeader))
		c.JSON(status, out)
	})

	srv := &http.Server{Handler: r, ReadHeaderTimeout: 5 * time.Second}
	log.Fatal(srv.Serve(example.Listen()))
}

func readBody(c *gin.Context) ([]byte, bool) {
	body, err := io.ReadAll(http.MaxBytesReader(c.Writer, c.Request.Body, mailapp.MaxBody))
	if err != nil {
		c.JSON(http.StatusRequestEntityTooLarge, gin.H{"error": "the body is too large or unreadable"})
		return nil, false
	}
	return body, true
}
