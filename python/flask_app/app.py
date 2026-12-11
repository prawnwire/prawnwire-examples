"""A Flask app with a route that sends mail and a webhook route for an agent mailbox.

    cd flask_app && flask --app app run --port 5000
"""

import json
import logging
import os
import re

from dotenv import load_dotenv
from flask import Flask, jsonify, request
from prawnwire import Prawnwire, PrawnwireError, verify_webhook_signature

load_dotenv()

app = Flask(__name__)
log = logging.getLogger(__name__)

EMAIL_FROM = os.environ["EMAIL_FROM"]
WEBHOOK_SECRET = os.environ["PRAWNWIRE_WEBHOOK_SECRET"]
EMAIL_PATTERN = re.compile(r"^[^@\s]{1,64}@[^@\s]+\.[^@\s]+$")

# One client for the whole process: it holds no per-request state. A missing key stops the app at start.
prawnwire = Prawnwire(base_url=os.environ.get("PRAWNWIRE_BASE_URL") or "https://api.prawnwire.com/v1")
handled: set[str] = set()  # event ids already answered (use a shared store with more than one process)


def problems_with(data: object) -> dict[str, str]:
    """What is wrong with the body of /send, by field. Empty when it is fine."""
    if not isinstance(data, dict):
        return {"body": "must be a JSON object"}
    found = {}
    to, subject, message = data.get("to"), data.get("subject"), data.get("message")
    if not (isinstance(to, str) and len(to) <= 254 and EMAIL_PATTERN.match(to)):
        found["to"] = "must be an email address"
    if not (isinstance(subject, str) and 1 <= len(subject) <= 200 and "\n" not in subject and "\r" not in subject):
        found["subject"] = "must be 1 to 200 characters on one line"
    if not (isinstance(message, str) and 1 <= len(message) <= 5000):
        found["message"] = "must be 1 to 5000 characters"
    return found


@app.post("/send")
def send():
    data = request.get_json(silent=True)
    found = problems_with(data)
    if found:
        return jsonify(error="invalid_request", fields=found), 400
    try:
        sent = prawnwire.emails.send(from_=EMAIL_FROM, to=data["to"], subject=data["subject"], text=data["message"], tag="flask-app")
    except PrawnwireError as error:
        log.error("send failed: status=%s code=%s", error.status, error.code)  # never log the message or the key
        return jsonify(error="send_failed"), 502
    return jsonify(id=sent["message_id"]), 202


@app.post("/webhooks/prawnwire")
def webhook():
    raw_body = request.get_data()  # the exact bytes Prawnwire signed, before any parsing
    if not verify_webhook_signature(raw_body, request.headers.get("Prawnwire-Signature", ""), WEBHOOK_SECRET):
        return "", 400
    try:
        event = json.loads(raw_body)
        detail = event["data"]["detail"] if event["type"] == "agent.message.received" else None
    except (ValueError, KeyError, TypeError):
        return "", 400
    if detail is None or event["id"] in handled:
        return "", 204

    mailbox = detail["mailbox"]
    try:
        mail = prawnwire.agent_mailboxes.messages.get(mailbox, detail["messageId"])
        if all(sender["address"] != mailbox for sender in mail["from_"]):
            prawnwire.agent_mailboxes.messages.send(
                mailbox,
                text=f'Thanks for your message "{mail["subject"]}". A person will read it and answer soon.',
                reply_to_message_id=mail["id"],
            )
    except PrawnwireError as error:
        log.error("reply failed: status=%s code=%s", error.status, error.code)
        return "", 500  # Prawnwire retries a delivery that was not answered with a 2xx
    handled.add(event["id"])
    return "", 204
