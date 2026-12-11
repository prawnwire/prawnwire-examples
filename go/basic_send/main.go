// Basic send: one message with a text and an HTML body.
package main

import (
	"context"
	"fmt"

	"github.com/prawnwire/prawnwire-examples/go/internal/example"
	"github.com/prawnwire/prawnwire-go"
)

func main() {
	client := example.Client()

	sent, err := client.Emails.Send(context.Background(), prawnwire.SendEmailParams{
		From:    example.MustEnv("EMAIL_FROM"),
		To:      []string{example.MustEnv("EMAIL_TO")},
		Subject: "Hello from Prawnwire",
		Text:    "Hi, this message was sent with the Prawnwire Go client.",
		HTML:    "<p>Hi, this message was sent with the <strong>Prawnwire</strong> Go client.</p>",
		Tag:     "basic-send",
	})
	if err != nil {
		example.Fatal("send", err)
	}

	fmt.Println("sent", sent.MessageID, "at", sent.SubmittedAt)
}
