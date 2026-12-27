// Command e2e runs every example and every app route against the mock API in
// mock.go and checks that each request was the expected one. It takes the
// directory of the built binaries as its only argument. test.sh builds them.
package main

import (
	"bufio"
	"bytes"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"fmt"
	"io"
	"net/http"
	"os"
	"os/exec"
	"path/filepath"
	"regexp"
	"strings"
	"sync"
	"time"
)

const (
	webhookSecret = "whsec_e2e_test_secret_0123456789abcdef"
	emailFrom     = "Ada <ada@example.com>"
	emailTo       = "grace@example.org"
	messageID     = "aW5ib3g6MTc2NDQ5ODAwMDoxMjM"
	mailboxPath   = "/v1/agent-mailboxes/walk-3%40example.com"
)

type harness struct {
	bin      string
	dir      string
	mock     *mock
	servers  []*server
	checks   int
	failures []string
	logs     lockedBuffer
}

type lockedBuffer struct {
	mu sync.Mutex
	b  bytes.Buffer
}

func (l *lockedBuffer) Write(p []byte) (int, error) {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.Write(p)
}

func (l *lockedBuffer) String() string {
	l.mu.Lock()
	defer l.mu.Unlock()
	return l.b.String()
}

func main() { os.Exit(run()) }

func run() int {
	if len(os.Args) != 2 {
		fmt.Fprintln(os.Stderr, "usage: e2e <directory of built examples>")
		return 2
	}
	dir, err := os.MkdirTemp("", "prawnwire-e2e-")
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 2
	}
	defer os.RemoveAll(dir)
	m, err := startMock()
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 2
	}
	defer m.srv.Close()

	h := &harness{bin: os.Args[1], dir: dir, mock: m}
	defer h.stopAll()

	h.basicSend()
	h.batchSend()
	h.attachments()
	h.cidAttachments()
	h.domains()
	h.preventThreading()
	h.newsletterContacts()
	h.withTemplate()
	h.events()
	h.doubleOptIn()
	h.inbound()
	h.app("chi_app")
	h.app("gin_app")

	if len(h.failures) > 0 {
		fmt.Printf("\nserver logs:\n%s\n", h.logs.String())
		fmt.Printf("e2e: FAILED, %d of %d checks\n", len(h.failures), h.checks)
		for _, f := range h.failures {
			fmt.Println("  -", f)
		}
		return 1
	}
	fmt.Printf("e2e: all %d checks passed\n", h.checks)
	return 0
}

// ---- the examples ----

func (h *harness) basicSend() {
	h.runOnce("basic_send")
	h.expect("basic_send", want{method: "POST", path: "/v1/email", check: func(b any) string {
		return problem(eq(b, "From", emailFrom), eq(b, "To", emailTo), nonEmpty(b, "Subject"), nonEmpty(b, "TextBody"), nonEmpty(b, "HtmlBody"))
	}})
}

func (h *harness) batchSend() {
	out := h.runOnce("batch_send")
	h.expect("batch_send", want{method: "POST", path: "/v1/email/batch", check: func(b any) string {
		list, _ := b.([]any)
		if len(list) != 3 {
			return fmt.Sprintf("want 3 messages, got %d", len(list))
		}
		return problem(nonEmpty(list[0], "TextBody"), eq(list[1], "TextBody", nil), nonEmpty(list[2], "TextBody"))
	}})
	h.assert("batch_send reports the refusal", strings.Contains(out, "message 2 refused: code 300") && strings.Contains(out, "2 accepted, 1 refused"), out)
}

func (h *harness) attachments() {
	h.runOnce("attachments")
	h.expect("attachments", want{method: "POST", path: "/v1/email", check: func(b any) string {
		list := array(b, "Attachments")
		if len(list) != 2 {
			return fmt.Sprintf("want 2 attachments, got %d", len(list))
		}
		return problem(
			eq(list[0], "Name", "report.csv"), decoded(list[0], "Content", "month,signups\n2026-10,120\n2026-11,168\n"), eq(list[0], "ContentType", "text/csv"),
			eq(list[1], "Name", "notes.txt"), decoded(list[1], "Content", "Notes\n- Numbers are final.\n"),
		)
	}})
}

func (h *harness) cidAttachments() {
	h.runOnce("cid_attachments")
	h.expect("cid_attachments", want{method: "POST", path: "/v1/email", check: func(b any) string {
		list := array(b, "Attachments")
		if len(list) != 1 {
			return fmt.Sprintf("want 1 attachment, got %d", len(list))
		}
		html, _ := field(b, "HtmlBody").(string)
		return problem(eq(list[0], "ContentID", "logo"), eq(list[0], "ContentType", "image/png"), nonEmpty(list[0], "Content"),
			when(!strings.Contains(html, `src="cid:logo"`), "HtmlBody does not point at cid:logo"))
	}})
}

func (h *harness) domains() {
	out := h.runOnce("domains")
	h.expect("domains", want{method: "GET", path: "/v1/domains", check: func(b any) string { return when(b != nil, "a GET has no body") }})
	h.assert("domains prints the list", strings.Contains(out, "example.com: verified") && strings.Contains(out, "mail.example.org: pending"), out)
}

func (h *harness) preventThreading() {
	h.runOnce("prevent_threading")
	var seen []string
	check := func(b any) string {
		headers := array(b, "Headers")
		if len(headers) != 1 || field(headers[0], "Name") != "X-Entity-Ref-ID" {
			return "want one X-Entity-Ref-ID header"
		}
		id, _ := field(headers[0], "Value").(string)
		seen = append(seen, id)
		return when(len(id) < 16, "the header value is too short to be unique")
	}
	h.expect("prevent_threading", want{method: "POST", path: "/v1/email", check: check}, want{method: "POST", path: "/v1/email", check: check})
	h.assert("prevent_threading uses a different value per message", len(seen) == 2 && seen[0] != seen[1], fmt.Sprint(seen))
}

func (h *harness) newsletterContacts() {
	h.runOnce("newsletter_contacts")
	h.expect("newsletter_contacts",
		want{method: "POST", path: "/v1/contacts", check: func(b any) string {
			return problem(eq(b, "email", emailTo), nonEmpty(b, "consent_statement"), eq(b, "name", "Grace Example"))
		}},
		want{method: "POST", path: "/v1/contacts/tags", check: func(b any) string { return problem(eq(b, "email", emailTo), eq(b, "tag", "vip")) }},
		want{method: "POST", path: "/v1/contacts/tags/remove", check: func(b any) string { return problem(eq(b, "email", emailTo), eq(b, "tag", "vip")) }},
		want{method: "GET", path: "/v1/contacts", query: "limit=10&tag=newsletter"},
		want{method: "GET", path: "/v1/lists"},
	)
}

// withTemplate: one message with a template, its alias and its values.
func (h *harness) withTemplate() {
	h.runOnce("with_template")
	h.expect("with_template",
		want{method: "POST", path: "/v1/email/withTemplate", check: func(b any) string {
			return problem(eq(b, "TemplateAlias", "receipt"), eq(b, "Tag", "with-template"), eq(b, "From", emailFrom))
		}},
	)
}

// events: one event for a contact. The idempotency key travels as a header, not in the body.
func (h *harness) events() {
	h.runOnce("events")
	h.expect("events",
		want{method: "POST", path: "/v1/events", check: func(b any) string {
			return problem(eq(b, "name", "plan_upgraded"), eq(b, "email", emailTo), absent(b, "idempotency_key"))
		}},
	)
}

// doubleOptIn: the confirmation link has to work once, and not when it was
// changed or when it has expired.
func (h *harness) doubleOptIn() {
	link := regexp.MustCompile(`https?://[^\s"<>]+(/confirm\?token=[A-Za-z0-9_.\-]+)`)

	s := h.start("double_opt_in", "CONFIRM_TTL_SECONDS=3600")
	if s == nil {
		return
	}
	subscribe := func(s *server, email string) (int, string) {
		return h.post(s.url+"/subscribe", "application/json", fmt.Sprintf(`{"email":%q}`, email), nil)
	}

	status, _ := subscribe(s, "not an address")
	h.assert("double_opt_in refuses a bad address", status == 400, fmt.Sprint(status))
	h.expect("double_opt_in bad address sends nothing")

	status, _ = subscribe(s, emailTo)
	h.assert("double_opt_in accepts a sign-up", status == 202, fmt.Sprint(status))
	var path string
	h.expect("double_opt_in sends the confirmation email", want{method: "POST", path: "/v1/email", check: func(b any) string {
		text, _ := field(b, "TextBody").(string)
		found := link.FindStringSubmatch(text)
		if found == nil {
			return "no confirmation link in the text body"
		}
		path = found[1]
		return problem(eq(b, "To", emailTo), eq(b, "From", emailFrom))
	}})
	if path == "" {
		return
	}

	status, _ = h.get(s.url + path[:len(path)-1] + flip(path[len(path)-1]))
	h.assert("double_opt_in refuses a changed link", status == 400, fmt.Sprint(status))
	status, _ = h.get(s.url + "/confirm")
	h.assert("double_opt_in refuses a missing token", status == 400, fmt.Sprint(status))
	h.expect("double_opt_in adds nobody for a bad link")

	status, _ = h.get(s.url + path)
	h.assert("double_opt_in confirms with the real link", status == 200, fmt.Sprint(status))
	h.expect("double_opt_in adds the contact", want{method: "POST", path: "/v1/contacts", check: func(b any) string {
		statement, _ := field(b, "consent_statement").(string)
		return problem(eq(b, "email", emailTo), when(!strings.Contains(statement, "double opt-in"), "the consent statement does not say how consent was given"))
	}})

	// A server whose links are already expired when they are issued.
	expired := h.start("double_opt_in", "CONFIRM_TTL_SECONDS=-60")
	if expired == nil {
		return
	}
	subscribe(expired, emailTo)
	path = ""
	h.expect("double_opt_in (expiring) sends the email", want{method: "POST", path: "/v1/email", check: func(b any) string {
		text, _ := field(b, "TextBody").(string)
		if found := link.FindStringSubmatch(text); found != nil {
			path = found[1]
		}
		return ""
	}})
	status, _ = h.get(expired.url + path)
	h.assert("double_opt_in refuses an expired link", path != "" && status == 400, fmt.Sprint(status))
	h.expect("double_opt_in adds nobody for an expired link")
}

func flip(c byte) string {
	if c == 'A' {
		return "B"
	}
	return "A"
}

func (h *harness) inbound() {
	s := h.start("inbound", "PRAWNWIRE_WEBHOOK_SECRET="+webhookSecret)
	if s == nil {
		return
	}
	body := eventBody("agent.message.received")

	status, _ := h.webhook(s, body, signature(body, time.Now().Unix()))
	h.assert("inbound accepts a good signature", status == 200, fmt.Sprint(status))
	h.expect("inbound reads the message and replies in its thread",
		want{method: "GET", path: mailboxPath + "/messages/" + messageID},
		want{method: "POST", path: mailboxPath + "/messages", check: func(b any) string {
			return problem(eq(b, "reply_to", messageID), nonEmpty(b, "text"))
		}},
	)

	h.badSignatures("inbound", s, body)

	other := eventBody("agent.message.delivered")
	status, _ = h.webhook(s, other, signature(other, time.Now().Unix()))
	h.assert("inbound ignores other events", status == 200, fmt.Sprint(status))
	h.expect("inbound does nothing for other events")
}

// badSignatures sends the deliveries a webhook route has to refuse and checks
// that none of them reached the API.
func (h *harness) badSignatures(name string, s *server, body []byte) {
	now := time.Now().Unix()
	good := signature(body, now)
	cases := []struct {
		what   string
		body   []byte
		header string
	}{
		{"a wrong signature", body, fmt.Sprintf("t=%d,v1=%s", now, strings.Repeat("0", 64))},
		{"a body that was changed", append([]byte(nil), bytes.Replace(body, []byte("order"), []byte("ordeX"), 1)...), good},
		{"a stale timestamp", body, signature(body, now-3600)},
		{"a missing header", body, ""},
		{"a header that is not a signature", body, "garbage"},
	}
	for _, c := range cases {
		status, _ := h.webhook(s, c.body, c.header)
		h.assert(name+" refuses "+c.what, status == 401, fmt.Sprint(status))
	}
	h.expect(name + " does nothing for bad signatures")
}

// app tests a framework app: the send route and the webhook route.
func (h *harness) app(name string) {
	s := h.start(name, "PRAWNWIRE_WEBHOOK_SECRET="+webhookSecret)
	if s == nil {
		return
	}
	send := func(body string) (int, string) { return h.post(s.url+"/send", "application/json", body, nil) }

	status, out := send(fmt.Sprintf(`{"to":%q,"subject":"Hi","text":"A body"}`, emailTo))
	h.assert(name+" sends", status == 200 && strings.Contains(out, `"messageId"`), fmt.Sprint(status, out))
	h.expect(name+" sends one email", want{method: "POST", path: "/v1/email", check: func(b any) string {
		return problem(eq(b, "From", emailFrom), eq(b, "To", emailTo), eq(b, "Subject", "Hi"), eq(b, "TextBody", "A body"))
	}})

	invalid := map[string]string{
		"a bad address":             `{"to":"nope","subject":"s","text":"t"}`,
		"a display name":            `{"to":"Grace <grace@example.org>","subject":"s","text":"t"}`,
		"an empty subject":          `{"to":"grace@example.org","subject":"","text":"t"}`,
		"a subject with a newline":  `{"to":"grace@example.org","subject":"a\nBcc: x@example.com","text":"t"}`,
		"an empty text":             `{"to":"grace@example.org","subject":"s","text":""}`,
		"a field the route ignores": `{"to":"grace@example.org","subject":"s","text":"t","bcc":"x@example.com"}`,
		"text that is not JSON":     `not json`,
		"JSON that is not an object": `[]`,
	}
	for what, body := range invalid {
		status, _ := send(body)
		h.assert(name+" refuses "+what, status == 400, fmt.Sprint(status))
	}
	status, _ = send(`{"to":"grace@example.org","subject":"s","text":"` + strings.Repeat("x", 2<<20) + `"}`)
	h.assert(name+" refuses a huge body", status == 413, fmt.Sprint(status))
	h.expect(name + " sends nothing for invalid input")

	status, out = send(`{"to":"refused@example.com","subject":"s","text":"t"}`)
	h.assert(name+" answers 502 when the API refuses", status == 502, fmt.Sprint(status))
	h.assert(name+" does not echo the API's error or the key", !strings.Contains(out, "SECRET-UPSTREAM-DETAIL") && !strings.Contains(out, apiKey) && !strings.Contains(out, "ErrorCode"), out)
	h.expect(name+" made the refused send", want{method: "POST", path: "/v1/email"})

	body := eventBody("agent.message.received")
	status, _ = h.webhook(s, body, signature(body, time.Now().Unix()))
	h.assert(name+" accepts a good webhook", status == 200, fmt.Sprint(status))
	h.badSignatures(name, s, body)
}

// ---- running things ----

func (h *harness) env(extra ...string) []string {
	env := []string{
		"HOME=" + h.dir,
		"PRAWNWIRE_API_KEY=" + apiKey,
		"PRAWNWIRE_BASE_URL=" + h.mock.url,
		"EMAIL_FROM=" + emailFrom,
		"EMAIL_TO=" + emailTo,
		"CONFIRM_SECRET=e2e-confirm-secret-not-real",
		"PORT=0",
	}
	return append(env, extra...)
}

func (h *harness) runOnce(name string) string {
	cmd := exec.Command(filepath.Join(h.bin, name))
	cmd.Dir = h.dir // no .env file here
	cmd.Env = h.env()
	out, err := cmd.CombinedOutput()
	h.assert(name+" exits 0", err == nil, fmt.Sprintf("%v\n%s", err, out))
	return string(out)
}

type server struct {
	cmd *exec.Cmd
	url string
}

// start runs a server example and waits until it prints that it is listening.
func (h *harness) start(name string, extra ...string) *server {
	cmd := exec.Command(filepath.Join(h.bin, name))
	cmd.Dir = h.dir
	cmd.Env = h.env(extra...)
	cmd.Stderr = &h.logs
	stdout, err := cmd.StdoutPipe()
	if err == nil {
		err = cmd.Start()
	}
	if err != nil {
		h.assert(name+" starts", false, err.Error())
		return nil
	}
	s := &server{cmd: cmd}
	h.servers = append(h.servers, s)

	sc := bufio.NewScanner(stdout)
	for sc.Scan() {
		if addr, ok := strings.CutPrefix(sc.Text(), "listening on "); ok {
			s.url = "http://127.0.0.1:" + addr[strings.LastIndex(addr, ":")+1:]
			go func() { _, _ = io.Copy(io.Discard, stdout) }()
			h.assert(name+" starts", true, "")
			return s
		}
	}
	h.assert(name+" starts", false, "it exited before it listened")
	return nil
}

func (h *harness) stopAll() {
	for _, s := range h.servers {
		_ = s.cmd.Process.Kill()
		_ = s.cmd.Wait()
	}
}

var client = &http.Client{Timeout: 15 * time.Second}

func (h *harness) do(req *http.Request) (int, string) {
	resp, err := client.Do(req)
	if err != nil {
		h.assert("request to "+req.URL.Path, false, err.Error())
		return 0, ""
	}
	defer resp.Body.Close()
	body, _ := io.ReadAll(resp.Body)
	return resp.StatusCode, string(body)
}

func (h *harness) get(url string) (int, string) {
	req, _ := http.NewRequest(http.MethodGet, url, nil)
	return h.do(req)
}

func (h *harness) post(url, contentType, body string, headers map[string]string) (int, string) {
	req, _ := http.NewRequest(http.MethodPost, url, strings.NewReader(body))
	req.Header.Set("Content-Type", contentType)
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	return h.do(req)
}

func (h *harness) webhook(s *server, body []byte, header string) (int, string) {
	headers := map[string]string{}
	if header != "" {
		headers["Prawnwire-Signature"] = header
	}
	return h.post(s.url+"/webhook", "application/json", string(body), headers)
}

// ---- signing, written here on purpose: the test must not borrow the SDK's code ----

func signature(body []byte, t int64) string {
	mac := hmac.New(sha256.New, []byte(webhookSecret))
	fmt.Fprintf(mac, "%d.", t)
	mac.Write(body)
	return fmt.Sprintf("t=%d,v1=%s", t, hex.EncodeToString(mac.Sum(nil)))
}

func eventBody(eventType string) []byte {
	return []byte(fmt.Sprintf(`{"id":"evt_1842","type":%q,"createdAt":"2026-12-10T09:31:04.000Z","orgId":"0b7f3c1e-5a2d-4c8e-9f10-6d3e2a1b4c5d","data":{"contactId":null,"ref":null,"approximate":false,"detail":{"mailbox":"walk-3@example.com","messageId":%q,"folder":"inbox","from":"grace@example.org","subject":"Question about my order"}}}`, eventType, messageID))
}

// ---- checking the requests the mock saw ----

type want struct {
	method, path string
	query        string
	check        func(body any) string // returns what is wrong, or ""
}

// expect compares the requests since the last expect with the wanted ones, in order.
func (h *harness) expect(name string, wants ...want) {
	got := h.mock.take()
	if len(got) != len(wants) {
		var seen []string
		for _, c := range got {
			seen = append(seen, c.Method+" "+c.Path)
		}
		h.assert(name+": request count", false, fmt.Sprintf("want %d, got %d: %v", len(wants), len(got), seen))
		return
	}
	for i, w := range wants {
		c := got[i]
		label := fmt.Sprintf("%s: request %d (%s %s)", name, i+1, w.method, w.path)
		msg := problem(
			when(c.Method != w.method, "method was "+c.Method),
			when(c.Path != w.path, "path was "+c.Path),
			when(c.Query != w.query, "query was "+c.Query),
			when(c.Auth != "Bearer "+apiKey, "the key was not sent as a bearer token"),
		)
		if msg == "" && w.check != nil {
			msg = w.check(c.Body)
		}
		h.assert(label, msg == "", msg)
	}
}

func (h *harness) assert(name string, ok bool, detail string) {
	h.checks++
	if ok {
		fmt.Println("ok  ", name)
		return
	}
	fmt.Println("FAIL", name)
	h.failures = append(h.failures, name+": "+detail)
}

func field(b any, key string) any {
	m, _ := b.(map[string]any)
	return m[key]
}

func array(b any, key string) []any {
	list, _ := field(b, key).([]any)
	return list
}

func eq(b any, key string, want any) string {
	if got := field(b, key); got != want {
		return fmt.Sprintf("%s: want %v, got %v", key, want, got)
	}
	return ""
}

func absent(b any, key string) string {
	if got := field(b, key); got != nil {
		return key + " should not be in the body"
	}
	return ""
}

func nonEmpty(b any, key string) string {
	if s, _ := field(b, key).(string); s == "" {
		return key + " is empty"
	}
	return ""
}

func decoded(b any, key, want string) string {
	s, _ := field(b, key).(string)
	raw, err := base64.StdEncoding.DecodeString(s)
	if err != nil || string(raw) != want {
		return fmt.Sprintf("%s does not decode to the file content (%v)", key, err)
	}
	return ""
}

func when(bad bool, msg string) string {
	if bad {
		return msg
	}
	return ""
}

func problem(msgs ...string) string {
	var out []string
	for _, m := range msgs {
		if m != "" {
			out = append(out, m)
		}
	}
	return strings.Join(out, "; ")
}
