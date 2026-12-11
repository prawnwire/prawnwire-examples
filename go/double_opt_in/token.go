package main

import (
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"fmt"
	"strconv"
	"strings"
	"time"
)

// A confirmation token is "<email>.<expiry>.<signature>": the address and the
// Unix time it stops working, both base64url, and an HMAC SHA-256 of the first
// two parts keyed with CONFIRM_SECRET. Nothing is stored: the app can check a
// token it issued before a restart.

var errBadToken = errors.New("invalid or expired token")

func sign(secret []byte, payload string) string {
	mac := hmac.New(sha256.New, secret)
	mac.Write([]byte(payload))
	return base64.RawURLEncoding.EncodeToString(mac.Sum(nil))
}

func newToken(secret []byte, email string, expires time.Time) string {
	payload := base64.RawURLEncoding.EncodeToString([]byte(email)) + "." + strconv.FormatInt(expires.Unix(), 10)
	return payload + "." + sign(secret, payload)
}

// verifyToken returns the address a token was issued for.
func verifyToken(secret []byte, token string, now time.Time) (string, error) {
	parts := strings.Split(token, ".")
	if len(parts) != 3 {
		return "", errBadToken
	}
	payload := parts[0] + "." + parts[1]

	// Compare the signatures in constant time, and only then trust the payload.
	if !hmac.Equal([]byte(sign(secret, payload)), []byte(parts[2])) {
		return "", errBadToken
	}
	expires, err := strconv.ParseInt(parts[1], 10, 64)
	if err != nil || now.Unix() > expires {
		return "", errBadToken
	}
	email, err := base64.RawURLEncoding.DecodeString(parts[0])
	if err != nil {
		return "", errBadToken
	}
	return string(email), nil
}

func confirmLink(baseURL, token string) string {
	return fmt.Sprintf("%s/confirm?token=%s", strings.TrimRight(baseURL, "/"), token)
}
