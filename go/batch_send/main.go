// Batch send: several messages in one request, and what to do when the API
// accepts some and refuses others.
package main

import (
	"context"
	"fmt"

	"github.com/prawnwire/prawnwire-examples/go/internal/example"
	"github.com/prawnwire/prawnwire-go"
)

func main() {
	client := example.Client()
	from := example.MustEnv("EMAIL_FROM")
	to := example.MustEnv("EMAIL_TO")

	messages := []prawnwire.SendEmailParams{
		{From: from, To: []string{to}, Subject: "Batch message 1", Text: "The first message."},
		// No body: the API refuses this one, so you can see a refusal.
		{From: from, To: []string{to}, Subject: "Batch message 2 (refused on purpose)"},
		{From: from, To: []string{to}, Subject: "Batch message 3", Text: "The third message."},
	}

	// An error here means the whole request failed (bad key, network, more than
	// 500 messages). A refused message is not an error: it is a result.
	results, err := client.Emails.SendBatch(context.Background(), messages)
	if err != nil {
		example.Fatal("send batch", err)
	}

	// Results come back in the order the messages were sent.
	var refused []prawnwire.SendEmailParams
	for i, result := range results {
		if result.OK {
			fmt.Printf("message %d accepted: %s\n", i+1, result.MessageID)
			continue
		}
		fmt.Printf("message %d refused: code %d, %s\n", i+1, result.ErrorCode, result.Message)
		refused = append(refused, messages[i])
	}

	// The accepted messages are already on their way and are not undone. Fix or
	// drop the refused ones; do not send the whole batch again, or the accepted
	// ones go out twice.
	fmt.Printf("%d accepted, %d refused\n", len(results)-len(refused), len(refused))
}
