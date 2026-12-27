package main

import (
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"regexp"
	"strings"
	"sync"
)

// A small stand-in for the Prawnwire API. It records every request it gets and
// answers the routes the examples use. No network, no real key.

const apiKey = "pw_test_e2e_not_a_real_key"

type call struct {
	Method string
	Path   string // as sent on the wire, percent-encoded
	Query  string
	Auth   string
	Body   any // parsed JSON, nil when the request had no body
}

type mock struct {
	mu    sync.Mutex
	calls []call
	sent  int
	url   string
	srv   *http.Server
}

var (
	messageRoute = regexp.MustCompile(`^/v1/agent-mailboxes/([^/]+)/messages/([^/]+)$`)
	sendRoute    = regexp.MustCompile(`^/v1/agent-mailboxes/([^/]+)/messages$`)
)

func startMock() (*mock, error) {
	ln, err := net.Listen("tcp", "127.0.0.1:0")
	if err != nil {
		return nil, err
	}
	m := &mock{url: "http://" + ln.Addr().String() + "/v1"}
	m.srv = &http.Server{Handler: m}
	go func() { _ = m.srv.Serve(ln) }()
	return m, nil
}

// take returns the requests seen since the last call and forgets them.
func (m *mock) take() []call {
	m.mu.Lock()
	defer m.mu.Unlock()
	calls := m.calls
	m.calls = nil
	return calls
}

func (m *mock) ServeHTTP(w http.ResponseWriter, r *http.Request) {
	raw, _ := io.ReadAll(r.Body)
	c := call{Method: r.Method, Path: r.URL.EscapedPath(), Query: r.URL.RawQuery, Auth: r.Header.Get("Authorization")}
	if len(raw) > 0 {
		_ = json.Unmarshal(raw, &c.Body)
	}
	m.mu.Lock()
	m.calls = append(m.calls, c)
	m.sent++
	n := m.sent
	m.mu.Unlock()

	if c.Auth != "Bearer "+apiKey {
		reply(w, 401, map[string]any{"ErrorCode": 10, "Message": "Invalid API key."})
		return
	}

	switch route := r.Method + " " + c.Path; {
	case route == "POST /v1/email":
		msg, _ := c.Body.(map[string]any)
		if strings.Contains(str(msg, "To"), "refused@") {
			reply(w, 422, map[string]any{"ErrorCode": 400, "Message": "SECRET-UPSTREAM-DETAIL: the From domain is not verified."})
			return
		}
		reply(w, 200, accepted(str(msg, "To"), n))

	case route == "POST /v1/email/batch":
		msgs, _ := c.Body.([]any)
		out := make([]any, len(msgs))
		for i, item := range msgs {
			msg, _ := item.(map[string]any)
			if str(msg, "TextBody") == "" && str(msg, "HtmlBody") == "" {
				out[i] = map[string]any{"ErrorCode": 300, "Message": "Provide a TextBody, an HtmlBody, or both."}
			} else {
				out[i] = accepted(str(msg, "To"), n*10+i)
			}
		}
		reply(w, 200, out)

	case route == "POST /v1/email/withTemplate":
		msg, _ := c.Body.(map[string]any)
		model, _ := msg["TemplateModel"].(map[string]any)
		if _, ok := model["receipt_id"]; !ok {
			reply(w, 422, map[string]any{"ErrorCode": 1120, "Message": "The template needs a value for receipt_id."})
			return
		}
		reply(w, 200, accepted(str(msg, "To"), n))
	case route == "POST /v1/templates":
		reply(w, 200, map[string]any{"TemplateId": 7, "Name": "Receipt", "Active": true, "Alias": "receipt", "TemplateType": "Standard", "LayoutTemplate": nil})
	case route == "POST /v1/events":
		msg, _ := c.Body.(map[string]any)
		reply(w, 201, map[string]any{"data": map[string]any{"id": "evt_1", "name": str(msg, "name"), "contact_id": "7c0c6f0e-4f0e-4c52-9a43-3f1d9a0f8a11", "created_contact": false, "occurred_at": "2026-12-10T10:00:00.000Z"}})

	case route == "GET /v1/domains":
		reply(w, 200, map[string]any{"data": []any{
			map[string]any{"domain": "example.com", "status": "verified", "verified_at": "2026-11-02T10:15:00.000Z", "created_at": "2026-11-02T10:00:00.000Z"},
			map[string]any{"domain": "mail.example.org", "status": "pending", "verified_at": nil, "created_at": "2026-12-01T08:00:00.000Z"},
		}})

	case route == "POST /v1/contacts":
		msg, _ := c.Body.(map[string]any)
		reply(w, 201, map[string]any{"created": true, "data": contact(str(msg, "email"), "newsletter")})
	case route == "POST /v1/contacts/tags":
		msg, _ := c.Body.(map[string]any)
		reply(w, 200, map[string]any{"data": contact(str(msg, "email"), "newsletter", str(msg, "tag"))})
	case route == "POST /v1/contacts/tags/remove":
		msg, _ := c.Body.(map[string]any)
		reply(w, 200, map[string]any{"data": contact(str(msg, "email"), "newsletter")})
	case route == "GET /v1/contacts":
		reply(w, 200, map[string]any{"data": []any{contact("grace@example.org", "newsletter")}, "total": 1})
	case route == "GET /v1/lists":
		reply(w, 200, map[string]any{"data": []any{
			map[string]any{"id": "0b9a5d1e-7a41-4c0b-8f0e-6c1c3a9b2d10", "name": "Newsletter", "double_opt_in": false, "member_count": 1, "created_at": "2026-11-02T10:00:00.000Z"},
		}})

	case r.Method == "GET" && messageRoute.MatchString(c.Path):
		id := messageRoute.FindStringSubmatch(c.Path)[2]
		reply(w, 200, map[string]any{
			"id": id, "thread_id": "dGhyZWFkLWV4YW1wbGU", "folder": "inbox",
			"from":    []any{map[string]any{"name": "Grace Example", "address": "grace@example.org"}},
			"to":      []any{map[string]any{"name": nil, "address": "walk-3@example.com"}},
			"subject": "Question about my order", "date": "2026-12-10T09:31:02.000Z", "received_at": "2026-12-10T09:31:04.000Z",
			"snippet": "Where is my order?", "labels": []any{}, "cc": []any{}, "text": "Where is my order?", "html": nil,
			"links": []any{}, "attachments": []any{},
		})
	case r.Method == "POST" && sendRoute.MatchString(c.Path):
		reply(w, 202, map[string]any{"message_id": "<reply-1@example.com>", "thread_key": "<thread-1@example.com>", "to": []any{"grace@example.org"}})

	default:
		reply(w, 404, map[string]any{"error": map[string]any{"code": "not_found", "message": "no such route in the mock: " + route}})
	}
}

func accepted(to string, n int) map[string]any {
	return map[string]any{
		"To": to, "SubmittedAt": "2026-12-10T09:30:00.123Z", "MessageID": fmt.Sprintf("msg-%d", n), "ErrorCode": 0, "Message": "OK",
	}
}

func contact(email string, tags ...string) map[string]any {
	return map[string]any{
		"id": "7c0c6f0e-4f0e-4c52-9a43-3f1d9a0f8a11", "email": email, "name": "Grace Example", "status": "subscribed",
		"tags": tags, "fields": map[string]any{}, "lists": []any{},
		"consent":    map[string]any{"source": "api", "at": "2026-12-10T10:00:00.000Z"},
		"created_at": "2026-12-10T10:00:00.000Z", "status_changed_at": "2026-12-10T10:00:00.000Z",
	}
}

func reply(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(v)
}

func str(m map[string]any, key string) string {
	s, _ := m[key].(string)
	return s
}
