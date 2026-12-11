// Domains: list the domains of your organization and whether each is verified.
package main

import (
	"context"
	"fmt"

	"github.com/prawnwire/prawnwire-examples/go/internal/example"
)

func main() {
	client := example.Client()

	// Needs the domains:read scope.
	domains, err := client.Domains.List(context.Background())
	if err != nil {
		example.Fatal("list domains", err)
	}

	for _, domain := range domains {
		verified := "not verified yet"
		if domain.VerifiedAt != nil {
			verified = "verified at " + *domain.VerifiedAt
		}
		fmt.Printf("%s: %s, %s\n", domain.Domain, domain.Status, verified)
	}
	fmt.Printf("%d domains\n", len(domains))
}
