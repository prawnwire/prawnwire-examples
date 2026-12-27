// Send a message with a template: write the template once, then send it with the values for each message.
// Run once with --create to make the template. Its alias is "receipt".
package main

import (
	"context"
	"fmt"
	"os"

	"github.com/prawnwire/prawnwire-examples/go/internal/example"
	"github.com/prawnwire/prawnwire-go"
)

func main() {
	client := example.Client()
	ctx := context.Background()

	if len(os.Args) > 1 && os.Args[1] == "--create" {
		// The template routes use the API's own names, so the keys are PascalCase.
		_, err := client.Templates.Create(ctx, map[string]any{
			"Name":     "Receipt",
			"Alias":    "receipt",
			"Subject":  "Receipt {{receipt_id}}",
			"HtmlBody": "<p>Hi {{name}}, thanks for your order {{receipt_id}}.</p>",
			"TextBody": "Hi {{name}}, thanks for your order {{receipt_id}}.",
		})
		if err != nil {
			example.Fatal("create template", err)
		}
		fmt.Println("created the receipt template")
	}

	// The keys of TemplateModel are yours and are sent as they are. A value the template writes outside any
	// section is required: leave receipt_id out and the API refuses with code 1120.
	sent, err := client.Emails.SendWithTemplate(ctx, prawnwire.SendWithTemplateParams{
		From:          example.MustEnv("EMAIL_FROM"),
		To:            []string{example.MustEnv("EMAIL_TO")},
		TemplateAlias: "receipt",
		TemplateModel: map[string]any{
			"name":       "Grace",
			"receipt_id": "R-1042",
			"items":      []any{map[string]any{"title": "Seat", "price": "$5"}},
		},
		Tag: "with-template",
	})
	if err != nil {
		example.Fatal("send with template", err)
	}
	fmt.Printf("queued %s at %s\n", sent.MessageID, sent.SubmittedAt)
}
