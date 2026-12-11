// Newsletter contacts: add a contact with a consent statement, tag and untag
// it, and read contacts back. Needs an organization with Newsletters turned on
// and a key with contacts:write and contacts:read.
package main

import (
	"context"
	"fmt"

	"github.com/prawnwire/prawnwire-examples/go/internal/example"
	"github.com/prawnwire/prawnwire-go"
)

func main() {
	client := example.Client()
	ctx := context.Background()
	email := example.MustEnv("EMAIL_TO")

	// A new contact needs a consent statement: say where the person agreed.
	created, err := client.Contacts.Upsert(ctx, prawnwire.UpsertContactParams{
		Email:            email,
		Name:             prawnwire.Some("Grace Example"),
		Tags:             []string{"newsletter"},
		ConsentStatement: "Ticked the newsletter box on the sign-up form",
	})
	if err != nil {
		example.Fatal("add contact", err)
	}
	fmt.Printf("contact %s, new: %t, status: %s\n", created.Contact.Email, created.Created, created.Contact.Status)

	contact, err := client.Contacts.AddTag(ctx, email, "vip")
	if err != nil {
		example.Fatal("add tag", err)
	}
	fmt.Println("tags after adding vip:", contact.Tags)

	contact, err = client.Contacts.RemoveTag(ctx, email, "vip")
	if err != nil {
		example.Fatal("remove tag", err)
	}
	fmt.Println("tags after removing vip:", contact.Tags)

	page, err := client.Contacts.List(ctx, &prawnwire.ListContactsParams{Limit: prawnwire.Int(10), Tag: "newsletter"})
	if err != nil {
		example.Fatal("list contacts", err)
	}
	for _, c := range page.Contacts {
		fmt.Println("-", c.Email, c.Status)
	}

	lists, err := client.Lists.List(ctx)
	if err != nil {
		example.Fatal("list lists", err)
	}
	fmt.Printf("%d contact lists\n", len(lists))
}
