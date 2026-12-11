// Attachments: a file from bytes, and a file whose content is already base64.
package main

import (
	"context"
	"encoding/base64"
	"fmt"

	"github.com/prawnwire/prawnwire-examples/go/internal/example"
	"github.com/prawnwire/prawnwire-go"
)

func main() {
	client := example.Client()

	// Raw bytes: the client base64 encodes them. Read them from a file with
	// os.ReadFile in your own code.
	report := []byte("month,signups\n2026-10,120\n2026-11,168\n")

	// Content that is already base64 text is sent unchanged.
	notes := base64.StdEncoding.EncodeToString([]byte("Notes\n- Numbers are final.\n"))

	sent, err := client.Emails.Send(context.Background(), prawnwire.SendEmailParams{
		From:    example.MustEnv("EMAIL_FROM"),
		To:      []string{example.MustEnv("EMAIL_TO")},
		Subject: "Your monthly report",
		Text:    "The report is attached.",
		Attachments: []prawnwire.Attachment{
			{Filename: "report.csv", Content: report, ContentType: "text/csv"},
			{Filename: "notes.txt", ContentBase64: notes, ContentType: "text/plain"},
		},
	})
	if err != nil {
		example.Fatal("send", err)
	}

	fmt.Println("sent", sent.MessageID)
}
