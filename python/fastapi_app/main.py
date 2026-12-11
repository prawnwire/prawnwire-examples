"""A FastAPI app with a route that sends mail and a webhook route for an agent mailbox.

It uses the async client, so a slow API call never blocks the event loop.

    cd fastapi_app && uvicorn main:app --port 8000
"""

import json
import logging
import os
from contextlib import asynccontextmanager

from dotenv import load_dotenv
from fastapi import FastAPI, Request, Response
from pydantic import BaseModel, Field
from prawnwire import AsyncPrawnwire, PrawnwireError, verify_webhook_signature

load_dotenv()

log = logging.getLogger("uvicorn.error")

EMAIL_FROM = os.environ["EMAIL_FROM"]
WEBHOOK_SECRET = os.environ["PRAWNWIRE_WEBHOOK_SECRET"]

prawnwire = AsyncPrawnwire(base_url=os.environ.get("PRAWNWIRE_BASE_URL") or "https://api.prawnwire.com/v1")
handled: set[str] = set()  # event ids already answered (use a shared store with more than one process)


@asynccontextmanager
async def lifespan(_: FastAPI):
    yield
    await prawnwire.close()


app = FastAPI(lifespan=lifespan)


class SendRequest(BaseModel):
    to: str = Field(pattern=r"^[^@\s]{1,64}@[^@\s]+\.[^@\s]+$", max_length=254)
    subject: str = Field(min_length=1, max_length=200, pattern=r"^[^\r\n]+$")
    message: str = Field(min_length=1, max_length=5000)


@app.post("/send", status_code=202)
async def send(body: SendRequest, response: Response):  # FastAPI answers 422 for a body that does not validate
    try:
        sent = await prawnwire.emails.send(from_=EMAIL_FROM, to=body.to, subject=body.subject, text=body.message, tag="fastapi-app")
    except PrawnwireError as error:
        log.error("send failed: status=%s code=%s", error.status, error.code)  # never log the message or the key
        response.status_code = 502
        return {"error": "send_failed"}
    return {"id": sent["message_id"]}


@app.post("/webhooks/prawnwire")
async def webhook(request: Request):
    raw_body = await request.body()  # the exact bytes Prawnwire signed, before any parsing
    if not verify_webhook_signature(raw_body, request.headers.get("Prawnwire-Signature", ""), WEBHOOK_SECRET):
        return Response(status_code=400)
    try:
        event = json.loads(raw_body)
        detail = event["data"]["detail"] if event["type"] == "agent.message.received" else None
    except (ValueError, KeyError, TypeError):
        return Response(status_code=400)
    if detail is None or event["id"] in handled:
        return Response(status_code=204)

    mailbox = detail["mailbox"]
    try:
        mail = await prawnwire.agent_mailboxes.messages.get(mailbox, detail["messageId"])
        if all(sender["address"] != mailbox for sender in mail["from_"]):
            await prawnwire.agent_mailboxes.messages.send(
                mailbox,
                text=f'Thanks for your message "{mail["subject"]}". A person will read it and answer soon.',
                reply_to_message_id=mail["id"],
            )
    except PrawnwireError as error:
        log.error("reply failed: status=%s code=%s", error.status, error.code)
        return Response(status_code=500)  # Prawnwire retries a delivery that was not answered with a 2xx
    handled.add(event["id"])
    return Response(status_code=204)
