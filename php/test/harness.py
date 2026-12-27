"""Test harness shared by the example suites: a local mock of the Prawnwire API plus a few helpers.

Nothing here talks to Prawnwire. The mock listens on 127.0.0.1, records every request it gets, and answers like
the real API does for the routes the examples use. A suite starts examples and apps, drives them, and then
compares the recorded requests with the ones it expects.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import http.client
import json
import os
import re
import signal
import socket
import subprocess
import sys
import threading
import time
import uuid
from dataclasses import dataclass, field
from pathlib import Path
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any
from urllib.parse import parse_qsl, quote, unquote, urlsplit

API_KEY = "pw_test_mock_key_0123456789"
WEBHOOK_SECRET = "whsec_example_secret_0123456789abcdef"
MAILBOX = "agent@example.com"
MESSAGE_ID = "aW5ib3g6MTc2NDQ5ODAwMDoxMjM"
VERIFIED_DOMAIN = "example.com"
# Appears only in mock error messages: a client answer that contains it echoed a raw API error.
LEAK_MARKER = "mock-detail-7f3a"
SUPPRESSED_RECIPIENT = "suppressed@example.org"
# New for every run, so an app that remembers answered events (in a cache, say) does not skip it as a repeat.
EVENT_ID = "evt_" + uuid.uuid4().hex[:12]

MESSAGE = {
    "id": MESSAGE_ID,
    "thread_id": "dGhyZWFkLWV4YW1wbGU",
    "folder": "inbox",
    "from": [{"name": "Grace Example", "address": "grace@example.org"}],
    "to": [{"name": None, "address": MAILBOX}],
    "subject": "Order question",
    "date": "2026-12-10T09:31:02.000Z",
    "received_at": "2026-12-10T09:31:04.000Z",
    "snippet": "Where is my order?",
    "labels": [],
    "cc": [],
    "text": "Where is my order?",
    "html": None,
    "links": [],
    "attachments": [],
}


@dataclass
class Recorded:
    method: str
    target: str
    path: str  # raw path after /v1, still percent-encoded
    query: dict[str, str]
    headers: dict[str, str]
    raw: bytes
    json: Any = None

    @property
    def authorized(self) -> bool:
        return self.headers.get("authorization") == f"Bearer {API_KEY}"


@dataclass
class Mock:
    requests: list[Recorded] = field(default_factory=list)
    _lock: threading.Lock = field(default_factory=threading.Lock)
    _server: ThreadingHTTPServer | None = None
    _thread: threading.Thread | None = None

    def start(self) -> str:
        mock = self

        class Handler(BaseHTTPRequestHandler):
            protocol_version = "HTTP/1.1"

            def log_message(self, *args: Any) -> None:
                pass

            def handle_any(self) -> None:
                length = int(self.headers.get("Content-Length") or 0)
                raw = self.rfile.read(length) if length else b""
                parts = urlsplit(self.path)
                path = parts.path[len("/v1"):] if parts.path.startswith("/v1") else parts.path
                try:
                    body = json.loads(raw) if raw else None
                except ValueError:
                    body = None
                recorded = Recorded(
                    self.command,
                    self.path,
                    path,
                    dict(parse_qsl(parts.query)),
                    {k.lower(): v for k, v in self.headers.items()},
                    raw,
                    body,
                )
                with mock._lock:
                    mock.requests.append(recorded)
                status, payload = route(recorded)
                data = json.dumps(payload).encode()
                self.send_response(status)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(data)))
                self.end_headers()
                self.wfile.write(data)

            do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = handle_any

        self._server = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
        self._server.daemon_threads = True
        self._thread = threading.Thread(target=self._server.serve_forever, daemon=True)
        self._thread.start()
        return f"http://127.0.0.1:{self._server.server_address[1]}/v1"

    @property
    def port(self) -> int:
        assert self._server is not None
        return int(self._server.server_address[1])

    def stop(self) -> None:
        if self._server is not None:
            self._server.shutdown()
            self._server.server_close()

    def mark(self) -> int:
        with self._lock:
            return len(self.requests)

    def since(self, mark: int) -> list[Recorded]:
        with self._lock:
            return list(self.requests[mark:])


def _email_error(code: int, message: str) -> tuple[int, dict[str, Any]]:
    return 422, {"ErrorCode": code, "Message": f"{message} [{LEAK_MARKER}]"}


def _accept_email(message: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    sender = str(message.get("From", ""))
    if not sender.rstrip(">").endswith("@" + VERIFIED_DOMAIN):
        return _email_error(400, "The From address is not on a verified domain.")
    if SUPPRESSED_RECIPIENT in str(message.get("To", "")):
        return _email_error(406, "Every recipient is suppressed.")
    return 200, {
        "To": message.get("To"),
        "SubmittedAt": "2026-12-10T09:30:00.123Z",
        "MessageID": str(uuid.uuid4()),
        "ErrorCode": 0,
        "Message": "OK",
    }


def _accept_template_email(message: dict[str, Any]) -> tuple[int, dict[str, Any]]:
    model = message.get("TemplateModel")
    if not message.get("TemplateAlias") and message.get("TemplateId") is None:
        return _email_error(300, "Provide TemplateId or TemplateAlias.")
    if not isinstance(model, dict):
        return _email_error(300, "TemplateModel is required.")
    if "receipt_id" not in model:
        return _email_error(1120, "The template needs a value for receipt_id.")
    return _accept_email({**message, "TextBody": "x"})


def route(request: Recorded) -> tuple[int, dict[str, Any] | list[Any]]:
    method, path = request.method, request.path
    email_style = path.startswith(("/email", "/contacts"))
    if not request.authorized:
        if email_style:
            return 401, {"ErrorCode": 10, "Message": "No or invalid API key."}
        return 401, {"error": {"code": "unauthorized", "message": "No or invalid API key."}}
    if (method, path) == ("POST", "/email"):
        return _accept_email(request.json or {})
    if (method, path) == ("POST", "/email/batch"):
        items = request.json if isinstance(request.json, list) else []
        return 200, [_accept_email(item)[1] for item in items]
    if (method, path) == ("POST", "/email/withTemplate"):
        return _accept_template_email(request.json or {})
    if (method, path) == ("POST", "/events"):
        body = request.json or {}
        if not body.get("name") or not (body.get("email") or body.get("user_id")):
            return _email_error(300, "name and an email or a user_id are required.")
        return 201, {
            "data": {
                "id": "evt_1",
                "name": body["name"],
                "contact_id": "7c0c6f0e-4f0e-4c52-9a43-3f1d9a0f8a11",
                "created_contact": False,
                "occurred_at": "2026-12-10T10:00:00.000Z",
            }
        }
    if (method, path) == ("GET", "/domains"):
        return 200, {
            "data": [
                {"domain": "example.com", "status": "verified", "verified_at": "2026-11-02T10:15:00.000Z", "created_at": "2026-11-02T10:00:00.000Z"},
                {"domain": "mail.example.org", "status": "pending", "verified_at": None, "created_at": "2026-12-01T08:00:00.000Z"},
            ]
        }
    if (method, path) == ("POST", "/contacts"):
        body = request.json or {}
        contact = {
            "id": "7c0c6f0e-4f0e-4c52-9a43-3f1d9a0f8a11",
            "email": body.get("email"),
            "name": body.get("name"),
            "status": "subscribed",
            "tags": body.get("tags", []),
            "fields": body.get("fields", {}),
            "lists": body.get("lists", []),
            "consent": {"source": "api", "at": "2026-12-10T10:00:00.000Z"},
            "created_at": "2026-12-10T10:00:00.000Z",
            "status_changed_at": "2026-12-10T10:00:00.000Z",
        }
        return 201, {"created": True, "data": contact}
    if (method, path) == ("GET", "/contacts"):
        found = [{"id": "7c0c6f0e-4f0e-4c52-9a43-3f1d9a0f8a11", "email": request.query["email"], "tags": ["newsletter"]}] if "email" in request.query else []
        return 200, {"data": found, "total": None if "email" in request.query else len(found)}
    if (method, path) == ("POST", "/contacts/tags"):
        body = request.json or {}
        return 200, {"data": {"id": "7c0c6f0e-4f0e-4c52-9a43-3f1d9a0f8a11", "email": body.get("email"), "tags": [body.get("tag")]}}
    prefix = f"/agent-mailboxes/{quote(MAILBOX, safe='')}/messages"
    if method == "GET" and path == f"{prefix}/{MESSAGE_ID}":
        return 200, MESSAGE
    if method == "POST" and path == prefix:
        return 202, {"message_id": "<reply-1@example.com>", "thread_key": "<thread-1@example.com>", "to": ["grace@example.org"]}
    return 404, {"error": {"code": "not_found", "message": f"The mock has no route for {method} {path}."}}


def sign(body: bytes, secret: str = WEBHOOK_SECRET, at: int | None = None) -> str:
    """A Prawnwire-Signature header value: t=<unix seconds>,v1=<hex HMAC SHA-256 of "<t>.<body>">."""
    stamp = int(time.time()) if at is None else at
    digest = hmac.new(secret.encode(), f"{stamp}.".encode() + body, hashlib.sha256).hexdigest()
    return f"t={stamp},v1={digest}"


def received_event(message_id: str = MESSAGE_ID, mailbox: str = MAILBOX) -> bytes:
    """The raw body of an agent.message.received delivery."""
    event = {
        "id": EVENT_ID,
        "type": "agent.message.received",
        "createdAt": "2026-12-10T09:31:04.000Z",
        "orgId": "0b7f3c1e-5a2d-4c8e-9f10-6d3e2a1b4c5d",
        "data": {
            "contactId": None,
            "ref": None,
            "approximate": False,
            "detail": {
                "mailbox": mailbox,
                "messageId": message_id,
                "folder": "inbox",
                "from": "grace@example.org",
                "subject": "Order question",
            },
        },
    }
    return json.dumps(event, separators=(",", ":")).encode()


def test_event() -> bytes:
    return json.dumps({"id": "evt_1", "type": "webhook.test", "createdAt": "2026-12-10T09:31:04.000Z", "orgId": "o", "data": {}}).encode()


def free_port() -> int:
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return int(sock.getsockname()[1])


def http_call(method: str, port: int, path: str, body: bytes | None = None, headers: dict[str, str] | None = None) -> tuple[int, str]:
    connection = http.client.HTTPConnection("127.0.0.1", port, timeout=30)
    try:
        connection.request(method, path, body=body, headers=headers or {})
        response = connection.getresponse()
        return response.status, response.read().decode("utf-8", "replace")
    finally:
        connection.close()


def post_json(port: int, path: str, payload: Any, extra: dict[str, str] | None = None) -> tuple[int, str]:
    headers = {"Content-Type": "application/json", **(extra or {})}
    return http_call("POST", port, path, json.dumps(payload).encode(), headers)


def post_webhook(port: int, path: str, body: bytes, signature: str | None) -> tuple[int, str]:
    headers = {"Content-Type": "application/json"}
    if signature is not None:
        headers["Prawnwire-Signature"] = signature
    return http_call("POST", port, path, body, headers)


class Runner:
    """Runs commands on the host, or inside a running Docker container when `container` is set."""

    def __init__(self, cwd: str, env: dict[str, str], container: str | None = None) -> None:
        self.cwd, self.env, self.container = cwd, env, container

    def argv(self, argv: list[str], extra: dict[str, str] | None = None) -> list[str]:
        if self.container is None:
            return argv
        merged = {**self.env, **(extra or {})}
        flags = [flag for key, value in merged.items() for flag in ("-e", f"{key}={value}")]
        return ["docker", "exec", "-i", "-w", self.cwd, *flags, self.container, *argv]

    def popen_env(self, extra: dict[str, str] | None) -> dict[str, str] | None:
        return {**os.environ, **self.env, **(extra or {})} if self.container is None else None

    def run(self, argv: list[str], extra: dict[str, str] | None = None, timeout: float = 120) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            self.argv(argv, extra),
            env=self.popen_env(extra),
            cwd=self.cwd if self.container is None else None,
            capture_output=True,
            text=True,
            timeout=timeout,
            stdin=subprocess.DEVNULL,
        )

    def serve(self, argv: list[str], port: int, extra: dict[str, str] | None = None) -> "Server":
        return Server(self, argv, port, extra)


class Server:
    """A long running process (an app, or an example that serves) that must accept connections on `port`."""

    def __init__(self, runner: Runner, argv: list[str], port: int, extra: dict[str, str] | None) -> None:
        self.port = port
        self.process = subprocess.Popen(
            runner.argv(argv, extra),
            env=runner.popen_env(extra),
            cwd=runner.cwd if runner.container is None else None,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            stdin=subprocess.DEVNULL,
            text=True,
            start_new_session=True,
        )

    def wait_ready(self, timeout: float = 120) -> None:
        """Block until the port accepts a connection, or fail early when the process exits."""
        deadline = time.monotonic() + timeout
        while True:
            if self.process.poll() is not None:
                raise RuntimeError(f"server exited with {self.process.returncode}:\n{self.output()}")
            try:
                socket.create_connection(("127.0.0.1", self.port), timeout=1).close()
                return
            except OSError:
                if time.monotonic() > deadline:
                    raise RuntimeError(f"server did not listen on {self.port} within {timeout}s:\n{self.output()}")
                threading.Event().wait(0.1)  # polling a TCP connect, not a timing guess

    def output(self) -> str:
        if self.process.poll() is None:
            return ""
        return self.process.stdout.read() if self.process.stdout else ""

    def __enter__(self) -> "Server":
        try:
            self.wait_ready()
        except BaseException:
            self.stop()
            raise
        return self

    def __exit__(self, *exc: object) -> None:
        self.stop()

    def stop(self) -> None:
        if self.process.poll() is None:
            os.killpg(self.process.pid, signal.SIGTERM)
            try:
                self.process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                os.killpg(self.process.pid, signal.SIGKILL)
                self.process.wait()
        if self.process.stdout:
            self.process.stdout.close()


def contains(actual: Any, expected: Any) -> bool:
    """True when `actual` holds everything in `expected`: dicts by subset, lists element by element, the rest by equality."""
    if isinstance(expected, dict):
        return isinstance(actual, dict) and all(k in actual and contains(actual[k], v) for k, v in expected.items())
    if isinstance(expected, list):
        return isinstance(actual, list) and len(actual) == len(expected) and all(contains(a, e) for a, e in zip(actual, expected))
    if isinstance(expected, re.Pattern):
        return isinstance(actual, str) and expected.search(actual) is not None
    return bool(actual == expected)


class Suite:
    def __init__(self, mock: Mock, user_agent: str) -> None:
        self.mock, self.user_agent = mock, re.compile(rf"^{user_agent}/\d+\.\d+\.\d+")
        self.passed = 0
        self.failures: list[str] = []

    def check(self, condition: bool, label: str, detail: str = "") -> bool:
        if condition:
            self.passed += 1
            print(f"ok   {label}")
        else:
            self.failures.append(label)
            print(f"FAIL {label}\n     {detail}".rstrip())
        return condition

    def requests(self, mark: int, expected: list[dict[str, Any]], label: str) -> list[Recorded]:
        """The requests since `mark` must be exactly `expected`, in order; each key is a subset match."""
        seen = self.mock.since(mark)
        shape = [(r.method, r.path) for r in seen]
        want = [(e["method"], e["path"]) for e in expected]
        if not self.check(shape == want, f"{label}: requests {want}", f"got {shape}"):
            return seen
        for index, (got, wanted) in enumerate(zip(seen, expected)):
            where = f"{label}: request {index + 1} ({got.method} {got.path})"
            self.check(got.authorized, f"{where} carries the API key")
            self.check(self.user_agent.match(got.headers.get("user-agent", "")) is not None, f"{where} has a prawnwire user agent", got.headers.get("user-agent", ""))
            if "body" in wanted:
                self.check(contains(got.json, wanted["body"]), f"{where} body", f"got {got.raw!r}")
            if "query" in wanted:
                self.check(contains(got.query, wanted["query"]), f"{where} query", f"got {got.query!r}")
            for name, value in wanted.get("headers", {}).items():
                self.check(contains(got.headers.get(name.lower(), ""), value), f"{where} header {name}", f"got {got.headers.get(name.lower())!r}")
        return seen

    def finish(self) -> None:
        print(f"\n{self.passed} checks passed, {len(self.failures)} failed")
        if self.failures:
            print("Failed: " + "; ".join(self.failures))
            sys.exit(1)
        print("ALL OK")


AGENT_MESSAGES = f"/agent-mailboxes/{quote(MAILBOX, safe='')}/messages"


def check_webhook(suite: Suite, port: int, path: str, label: str, bad_status: int = 400, dedupe: bool = True, malformed_status: int | None = None) -> None:
    """Drive an agent.message.received endpoint: a good delivery is read and answered, a bad one is refused untouched."""
    mock = suite.mock
    body = received_event()
    answered = [
        {"method": "GET", "path": f"{AGENT_MESSAGES}/{MESSAGE_ID}"},
        {"method": "POST", "path": AGENT_MESSAGES, "body": {"reply_to": MESSAGE_ID, "text": re.compile("Order question")}},
    ]

    mark = mock.mark()
    status, _ = post_webhook(port, path, body, sign(body))
    suite.check(status == 204, f"{label}: a good signature answers 204", f"got {status}")
    suite.requests(mark, answered, f"{label}: the message is read by id, then answered in its thread")

    if dedupe:
        mark = mock.mark()
        status, _ = post_webhook(port, path, body, sign(body))
        suite.check(status == 204, f"{label}: a repeated event id answers 204", f"got {status}")
        suite.requests(mark, [], f"{label}: a repeated event id is not answered twice")

    mark = mock.mark()
    status, _ = post_webhook(port, path, test_event(), sign(test_event()))
    suite.check(status == 204, f"{label}: a signed webhook.test answers 204", f"got {status}")
    suite.requests(mark, [], f"{label}: a webhook.test event makes no API call")

    refused = {
        "a wrong secret": (body, sign(body, secret="whsec_not_the_secret")),
        "no signature header": (body, None),
        "a garbled signature header": (body, "v1=abc"),
        "an old timestamp": (body, sign(body, at=int(time.time()) - 3600)),
        "a body changed after signing": (body.replace(b"Order", b"Other"), sign(body)),
        "a signed body that is not an event": (b"not json", sign(b"not json")),
    }
    for name, (payload, signature) in refused.items():
        mark = mock.mark()
        status, text = post_webhook(port, path, payload, signature)
        # A body that is signed but is not an event is a bad request, not a forged one: an app may tell them apart.
        wanted = (malformed_status or bad_status) if payload == b"not json" else bad_status
        suite.check(status == wanted, f"{label}: {name} answers {wanted}", f"got {status}")
        suite.check(len(mock.since(mark)) == 0, f"{label}: {name} makes no API call")
        suite.check(API_KEY not in text and LEAK_MARKER not in text, f"{label}: {name} leaks nothing")


def check_app(
    suite: Suite,
    port: int,
    label: str,
    email_from: str | re.Pattern[str],
    send_path: str = "/send",
    webhook_path: str = "/webhooks/prawnwire",
    invalid_statuses: tuple[int, ...] = (400,),
    bad_status: int = 400,
    dedupe: bool = True,
    send_body: dict[str, Any] | None = None,
    answer_key: str = "id",
    malformed_status: int | None = None,
) -> None:
    """Drive an app: its send route (good, invalid and refused input) and its webhook route."""
    mock = suite.mock
    good = {"to": "grace@example.org", "subject": "Hello", "message": "Hi Grace"}
    expected = {"From": email_from, "To": "grace@example.org", "Subject": "Hello", **(send_body or {"TextBody": "Hi Grace"})}

    mark = mock.mark()
    status, text = post_json(port, send_path, good)
    suite.check(status == 202, f"{label}: send answers 202", f"got {status} {text}")
    suite.check(f'"{answer_key}"' in text, f"{label}: send answers with {answer_key}", text)
    suite.requests(mark, [{"method": "POST", "path": "/email", "body": expected}], f"{label}: send")

    invalid = {
        "an address that is not one": {**good, "to": "not-an-address"},
        "a missing subject": {k: v for k, v in good.items() if k != "subject"},
        "a subject with a line break": {**good, "subject": "Hi\r\nBcc: spy@example.net"},
        "a message that is too long": {**good, "message": "x" * 5001},
        "a body that is not an object": ["to", "grace@example.org"],
    }
    for name, payload in invalid.items():
        mark = mock.mark()
        status, text = post_json(port, send_path, payload)
        suite.check(status in invalid_statuses, f"{label}: send refuses {name} with {invalid_statuses}", f"got {status}")
        suite.check(len(mock.since(mark)) == 0, f"{label}: send makes no API call for {name}")
    mark = mock.mark()
    status, _ = http_call("POST", port, send_path, b"{not json", {"Content-Type": "application/json"})
    suite.check(status in invalid_statuses, f"{label}: send refuses a body that is not JSON", f"got {status}")
    suite.check(len(mock.since(mark)) == 0, f"{label}: send makes no API call for a body that is not JSON")

    mark = mock.mark()
    status, text = post_json(port, send_path, {**good, "to": SUPPRESSED_RECIPIENT})
    suite.check(status == 502, f"{label}: a refused send answers 502", f"got {status}")
    suite.check(len(mock.since(mark)) == 1, f"{label}: a refused send is tried once, never retried")
    suite.check(LEAK_MARKER not in text and API_KEY not in text and "ErrorCode" not in text, f"{label}: a refused send leaks nothing", text)

    check_webhook(suite, port, webhook_path, label, bad_status, dedupe, malformed_status)


EMAIL_FROM = "Ada Example <ada@example.com>"
EMAIL_TO = "grace@example.org"
OPTIN_SECRET = "optin-secret-for-the-test-only"
UNIQUE_ID = re.compile(r"^[0-9a-f-]{32,36}$")  # a UUID, or 32 hex characters


def check_examples(suite: Suite, example: Any, assets: Path, language: str) -> None:
    """Run the script examples (every one but inbound) and check the requests each one makes.

    `example(name, *args, extra=None, ok=True)` runs one example and returns its stdout.
    """
    mock = suite.mock

    def b64(data: bytes) -> str:
        return base64.b64encode(data).decode()

    mark = mock.mark()
    out = example("basic_send")
    suite.requests(
        mark,
        [{"method": "POST", "path": "/email", "body": {
            "From": EMAIL_FROM, "To": EMAIL_TO, "Subject": "Hello from Prawnwire", "Tag": "basic-send",
            "TextBody": re.compile(f"Prawnwire {language} client"), "HtmlBody": re.compile("<strong>Prawnwire</strong>"),
            "Metadata": {"example": "basic_send"},
        }}],
        "basic_send",
    )
    suite.check(out.startswith("Sent "), "basic_send prints the message id", out)

    mark = mock.mark()
    out = example("batch_send")
    suite.requests(
        mark,
        [{"method": "POST", "path": "/email/batch", "body": [
            {"From": EMAIL_FROM, "To": EMAIL_TO, "Subject": "Batch 1 of 3"},
            {"From": re.compile("unverified.example.net"), "Subject": "Batch 2 of 3"},
            {"From": EMAIL_FROM, "Subject": "Batch 3 of 3"},
        ]}],
        "batch_send",
    )
    suite.check("sent    Batch 1 of 3" in out and "refused Batch 2 of 3: code 400" in out and "2 sent, 1 refused" in out, "batch_send reports the mixed result", out)

    mark = mock.mark()
    example("with_attachments")
    suite.requests(
        mark,
        [{"method": "POST", "path": "/email", "body": {"Attachments": [
            {"Name": "report.csv", "ContentType": "text/csv", "Content": b64((assets / "report.csv").read_bytes())},
            {"Name": "note.txt", "ContentType": "text/plain", "Content": b64(b"Thanks for reading.\n")},
        ]}}],
        "with_attachments",
    )

    mark = mock.mark()
    example("with_cid_attachments")
    suite.requests(
        mark,
        [{"method": "POST", "path": "/email", "body": {
            "HtmlBody": re.compile('src="cid:logo"'),
            "Attachments": [{"Name": "logo.png", "ContentType": "image/png", "ContentID": "logo", "Content": b64((assets / "logo.png").read_bytes())}],
        }}],
        "with_cid_attachments",
    )

    mark = mock.mark()
    out = example("domains")
    suite.requests(mark, [{"method": "GET", "path": "/domains"}], "domains")
    suite.check("example.com" in out and "verified" in out and "not verified yet" in out, "domains prints each domain", out)

    mark = mock.mark()
    example("prevent_threading")
    sent = suite.requests(
        mark,
        [{"method": "POST", "path": "/email", "body": {"Subject": "Build finished", "Headers": [{"Name": "X-Entity-Ref-ID", "Value": UNIQUE_ID}]}}] * 2,
        "prevent_threading",
    )
    ids = {r.json["Headers"][0]["Value"] for r in sent if r.json}
    suite.check(len(ids) == 2, "prevent_threading gives each message its own X-Entity-Ref-ID", str(ids))

    # Double opt-in: subscribe sends a link, confirm adds the contact only for a genuine, unexpired token.
    def token_from(request: Recorded) -> str:
        match = re.search(r"token=([\w\-.]+)", request.json["TextBody"])
        assert match, request.raw
        return match.group(1)

    mark = mock.mark()
    example("double_optin", "subscribe", EMAIL_TO)
    sent = suite.requests(
        mark,
        [{"method": "POST", "path": "/email", "body": {"To": EMAIL_TO, "Tag": "double-optin", "TextBody": re.compile(r"http://localhost:8000/confirm\?token=")}}],
        "double_optin subscribe",
    )
    token = token_from(sent[0])
    mark = mock.mark()
    example("double_optin", "confirm", token)
    suite.requests(
        mark,
        [{"method": "POST", "path": "/contacts", "body": {"email": EMAIL_TO, "tags": ["newsletter"], "consent_statement": re.compile("confirmed the newsletter subscription")}}],
        "double_optin confirm adds the contact with a consent statement",
    )
    for name, bad in {
        "a tampered signature": token[:-1] + ("0" if token[-1] != "0" else "1"),
        "a token with no signature": token.split(".")[0],
        "garbage": "not-a-token",
    }.items():
        mark = mock.mark()
        example("double_optin", "confirm", bad, ok=False)
        suite.requests(mark, [], f"double_optin confirm refuses {name} and adds nobody")
    mark = mock.mark()
    example("double_optin", "subscribe", EMAIL_TO, extra={"OPTIN_TTL_SECONDS": "-60"})
    expired = token_from(suite.requests(mark, [{"method": "POST", "path": "/email"}], "double_optin subscribe (expired token)")[0])
    mark = mock.mark()
    example("double_optin", "confirm", expired, ok=False)
    suite.requests(mark, [], "double_optin confirm refuses an expired token and adds nobody")
    mark = mock.mark()
    example("double_optin", "confirm", token, extra={"DOUBLE_OPTIN_SECRET": "another-secret"}, ok=False)
    suite.requests(mark, [], "double_optin confirm refuses a token signed with another secret")

    mark = mock.mark()
    out = example("newsletter_contacts")
    suite.requests(
        mark,
        [
            {"method": "POST", "path": "/contacts", "body": {"email": EMAIL_TO, "name": "Grace Example", "tags": ["newsletter"], "consent_statement": re.compile("newsletter box")}},
            {"method": "GET", "path": "/contacts", "query": {"email": EMAIL_TO}},
            {"method": "POST", "path": "/contacts/tags", "body": {"email": EMAIL_TO, "tag": "welcome-series"}},
        ],
        "newsletter_contacts",
    )
    suite.check("Created " + EMAIL_TO in out and "Found 1 contact" in out, "newsletter_contacts prints what it did", out)

    mark = mock.mark()
    out = example("with_template")
    suite.requests(
        mark,
        [{"method": "POST", "path": "/email/withTemplate", "body": {"TemplateAlias": "receipt", "Tag": "with-template", "TemplateModel": {"name": "Grace", "receipt_id": "R-1042", "items": [{"title": "Seat", "price": "$5"}]}}}],
        "with_template",
    )
    suite.check("Sent " in out, "with_template prints the message id", out)

    mark = mock.mark()
    out = example("events", EMAIL_TO)
    suite.requests(
        mark,
        [{"method": "POST", "path": "/events", "body": {"name": "plan_upgraded", "email": EMAIL_TO, "properties": {"plan": "pro", "seat_count": 5}}}],
        "events",
    )
    suite.check("Recorded plan_upgraded for contact" in out, "events prints what it recorded", out)
