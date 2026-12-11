// Prevent threading: mail apps such as Gmail group messages with the same
// subject into one conversation. For messages that should each stand alone
// (alerts, receipts), give every message a header whose value is unique.
package main

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"fmt"

	"github.com/prawnwire/prawnwire-examples/go/internal/example"
	"github.com/prawnwire/prawnwire-go"
)

// newRefID returns a random value, different for every message.
func newRefID() string {
	b := make([]byte, 16)
	if _, err := rand.Read(b); err != nil {
		panic(err) // the system random source is gone: nothing sensible to do
	}
	return hex.EncodeToString(b)
}

func main() {
	client := example.Client()
	ctx := context.Background()

	// Two messages with the same subject. Without the header Gmail shows them as
	// one conversation.
	for i := 1; i <= 2; i++ {
		sent, err := client.Emails.Send(ctx, prawnwire.SendEmailParams{
			From:    example.MustEnv("EMAIL_FROM"),
			To:      []string{example.MustEnv("EMAIL_TO")},
			Subject: "Your build finished",
			Text:    fmt.Sprintf("Build %d passed.", i),
			Headers: []prawnwire.Header{
				{Name: "X-Entity-Ref-ID", Value: newRefID()},
			},
		})
		if err != nil {
			example.Fatal("send", err)
		}
		fmt.Println("sent", sent.MessageID)
	}
}
