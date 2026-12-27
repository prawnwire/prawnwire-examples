// Record an event for a contact, with an idempotency key. Needs an organization with Newsletters turned on and a
// key with events:write.
package main

import (
	"context"
	"fmt"
	"os"

	"github.com/prawnwire/prawnwire-examples/go/internal/example"
)

func main() {
	client := example.Client()
	ctx := context.Background()
	email := example.MustEnv("EMAIL_TO")
	if len(os.Args) > 1 {
		email = os.Args[1]
	}

	// An event is about a contact, found by email or by your own user id. The same idempotency key records the
	// event once, so a retry is safe. The answers of these calls are maps under the API's own names.
	event, err := client.Events.Send(ctx, map[string]any{
		"name":            "plan_upgraded",
		"email":           email,
		"properties":      map[string]any{"plan": "pro", "seat_count": 5},
		"idempotency_key": "plan-upgraded-" + email,
	})
	if err != nil {
		example.Fatal("record event", err)
	}
	fmt.Printf("recorded %v for contact %v\n", event["name"], event["contact_id"])
}
