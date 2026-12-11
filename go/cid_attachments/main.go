// Inline images: an attachment with a ContentID that the HTML shows with a
// cid: link.
package main

import (
	"context"
	"fmt"

	"github.com/prawnwire/prawnwire-examples/go/internal/example"
	"github.com/prawnwire/prawnwire-go"
)

// A 1x1 PNG, base64 encoded, so the example needs no image file.
const logoPNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

func main() {
	client := example.Client()

	sent, err := client.Emails.Send(context.Background(), prawnwire.SendEmailParams{
		From:    example.MustEnv("EMAIL_FROM"),
		To:      []string{example.MustEnv("EMAIL_TO")},
		Subject: "A message with an inline image",
		Text:    "This message has an inline image. Open it in an HTML capable mail app.",
		// src="cid:logo" points at the attachment whose ContentID is "logo".
		HTML: `<p>Hello!</p><p><img src="cid:logo" alt="Logo" width="64" height="64"></p>`,
		Attachments: []prawnwire.Attachment{
			{Filename: "logo.png", ContentBase64: logoPNG, ContentType: "image/png", ContentID: "logo"},
		},
	})
	if err != nil {
		example.Fatal("send", err)
	}

	fmt.Println("sent", sent.MessageID)
}
