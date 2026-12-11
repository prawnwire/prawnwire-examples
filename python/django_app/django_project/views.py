import json
import logging
import re

from django.conf import settings
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.views.decorators.csrf import csrf_exempt
from django.views.decorators.http import require_POST
from prawnwire import Prawnwire, PrawnwireError, verify_webhook_signature

log = logging.getLogger(__name__)

EMAIL_PATTERN = re.compile(r"^[^@\s]{1,64}@[^@\s]+\.[^@\s]+$")

# One client for the whole process: it holds no per-request state. A missing key stops the app at start.
prawnwire = Prawnwire(settings.PRAWNWIRE_API_KEY, base_url=settings.PRAWNWIRE_BASE_URL)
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


@csrf_exempt  # a JSON API for other servers, not a browser form: put your own authentication here
@require_POST
def send(request: HttpRequest) -> HttpResponse:
    try:
        data = json.loads(request.body)
    except ValueError:
        data = None
    found = problems_with(data)
    if found:
        return JsonResponse({"error": "invalid_request", "fields": found}, status=400)
    try:
        sent = prawnwire.emails.send(from_=settings.EMAIL_FROM, to=data["to"], subject=data["subject"], text=data["message"], tag="django-app")
    except PrawnwireError as error:
        log.error("send failed: status=%s code=%s", error.status, error.code)  # never log the message or the key
        return JsonResponse({"error": "send_failed"}, status=502)
    return JsonResponse({"id": sent["message_id"]}, status=202)


@csrf_exempt  # Prawnwire cannot send a CSRF token: the signature is the proof of origin
@require_POST
def webhook(request: HttpRequest) -> HttpResponse:
    raw_body = request.body  # the exact bytes Prawnwire signed, before any parsing
    if not verify_webhook_signature(raw_body, request.headers.get("Prawnwire-Signature", ""), settings.PRAWNWIRE_WEBHOOK_SECRET):
        return HttpResponse(status=400)
    try:
        event = json.loads(raw_body)
        detail = event["data"]["detail"] if event["type"] == "agent.message.received" else None
    except (ValueError, KeyError, TypeError):
        return HttpResponse(status=400)
    if detail is None or event["id"] in handled:
        return HttpResponse(status=204)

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
        return HttpResponse(status=500)  # Prawnwire retries a delivery that was not answered with a 2xx
    handled.add(event["id"])
    return HttpResponse(status=204)
