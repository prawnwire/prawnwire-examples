"""An agent mailbox that answers its mail.

Prawnwire POSTs an `agent.message.received` event to your endpoint when mail arrives in the mailbox. The event
carries the mailbox and the message id, not the message. This server:

1. verifies the signature on the raw body, before it parses anything,
2. reads the message by id,
3. replies in the same thread.

Run it, then add the public address of /webhook as an endpoint with `agent_webhooks.create(url=..., events=[...])`
and put the `secret` it returns in PRAWNWIRE_WEBHOOK_SECRET.
"""

from __future__ import annotations

import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer

from _common import client, setting
from prawnwire import PrawnwireError, verify_webhook_signature

prawnwire = client()
handled: set[str] = set()  # event ids already answered; Prawnwire may deliver an event more than once


def handle_delivery(raw_body: bytes, signature: str) -> int:
    """Process one delivery and return the HTTP status to answer with."""
    if not verify_webhook_signature(raw_body, signature, setting("PRAWNWIRE_WEBHOOK_SECRET")):
        return 400
    try:
        event = json.loads(raw_body)
        detail = event["data"]["detail"] if event["type"] == "agent.message.received" else None
    except (ValueError, KeyError, TypeError):
        return 400
    if detail is None or event["id"] in handled:
        return 204  # another event type, or one we already answered

    mailbox = detail["mailbox"]
    try:
        mail = prawnwire.agent_mailboxes.messages.get(mailbox, detail["messageId"])
        if all(sender["address"] != mailbox for sender in mail["from_"]):  # never answer ourselves
            prawnwire.agent_mailboxes.messages.send(
                mailbox,
                text=f'Thanks for your message "{mail["subject"]}". A person will read it and answer soon.',
                reply_to_message_id=mail["id"],  # keeps the reply in the sender's thread
            )
    except PrawnwireError as error:
        print(f"Could not answer {event['id']}: status {error.status}, code {error.code}")
        return 500  # Prawnwire retries a delivery that was not answered with a 2xx
    handled.add(event["id"])
    return 204


class Handler(BaseHTTPRequestHandler):
    def do_POST(self) -> None:
        if self.path != "/webhook":
            self.send_error(404)
            return
        raw_body = self.rfile.read(int(self.headers.get("Content-Length") or 0))
        status = handle_delivery(raw_body, self.headers.get("Prawnwire-Signature", ""))
        self.send_response(status)
        self.send_header("Content-Length", "0")
        self.end_headers()

    def log_message(self, format: str, *args: object) -> None:
        pass


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "8000"))
    print(f"Listening on http://127.0.0.1:{port}/webhook", flush=True)
    HTTPServer(("127.0.0.1", port), Handler).serve_forever()
