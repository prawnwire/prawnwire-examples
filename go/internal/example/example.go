// Package example holds the small helpers every example shares: reading the
// environment, building the client and opening the listener of a server.
package example

import (
	"fmt"
	"log"
	"net"
	"os"

	"github.com/joho/godotenv"
	"github.com/prawnwire/prawnwire-go"
)

// Client builds a Prawnwire client from the environment. A .env file in the
// working directory is read first; variables that are already set win.
func Client() *prawnwire.Client {
	_ = godotenv.Load()

	var opts []prawnwire.Option
	if baseURL := os.Getenv("PRAWNWIRE_BASE_URL"); baseURL != "" {
		opts = append(opts, prawnwire.WithBaseURL(baseURL))
	}
	// An empty key makes the client read PRAWNWIRE_API_KEY itself.
	client, err := prawnwire.New("", opts...)
	if err != nil {
		log.Fatalf("prawnwire: %v", err)
	}
	return client
}

// MustEnv returns a variable that has to be set and stops the program when it
// is not.
func MustEnv(name string) string {
	value := os.Getenv(name)
	if value == "" {
		log.Fatalf("%s is not set: copy .env.example to .env and fill it in", name)
	}
	return value
}

// Fatal stops the program with an error from the SDK. The SDK never puts the
// API key in an error, so printing it is safe.
func Fatal(what string, err error) {
	log.Fatalf("%s: %v", what, err)
}

// Listen opens the port in PORT (3000 when unset) and prints the address once
// it accepts connections. PORT=0 picks a free port.
func Listen() net.Listener {
	port := os.Getenv("PORT")
	if port == "" {
		port = "3000"
	}
	ln, err := net.Listen("tcp", ":"+port)
	if err != nil {
		log.Fatalf("listen: %v", err)
	}
	fmt.Printf("listening on %s\n", ln.Addr())
	return ln
}
