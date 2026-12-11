"""Double opt-in: your app sends its own confirmation link, and adds the contact only once it is clicked.

    python examples/double_optin.py subscribe grace@example.org
    python examples/double_optin.py confirm <token from the link in the email>

The link carries a signed token: the address and an expiry time, signed with DOUBLE_OPTIN_SECRET, so the app
needs no database to remember who asked. In a real app `subscribe` runs in your sign-up route and `confirm` in
the route the link points at. Only `confirm` touches the contact list, and it records a consent statement.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import os
import sys
import time

from _common import client, setting
from prawnwire import PrawnwireError


def _sign(payload: str, secret: str) -> str:
    return hmac.new(secret.encode(), payload.encode(), hashlib.sha256).hexdigest()


def make_token(email: str, secret: str, ttl_seconds: int, now: float | None = None) -> str:
    """A token for `email` that stops working `ttl_seconds` from now."""
    expires = int((time.time() if now is None else now) + ttl_seconds)
    payload = base64.urlsafe_b64encode(f"{email}|{expires}".encode()).decode().rstrip("=")
    return f"{payload}.{_sign(payload, secret)}"


def read_token(token: str, secret: str, now: float | None = None) -> str | None:
    """The address in a genuine, unexpired token, or None."""
    payload, _, signature = token.partition(".")
    if not payload or not hmac.compare_digest(signature, _sign(payload, secret)):
        return None
    try:
        email, _, expires = base64.urlsafe_b64decode(payload + "=" * (-len(payload) % 4)).decode().rpartition("|")
        if int(expires) < (time.time() if now is None else now):
            return None
    except ValueError:
        return None
    return email


def subscribe(email: str) -> None:
    """Send the confirmation email. Nothing is stored and the contact is not added yet."""
    ttl = int(os.environ.get("OPTIN_TTL_SECONDS", "3600"))
    token = make_token(email, setting("DOUBLE_OPTIN_SECRET"), ttl)
    link = f"{os.environ.get('APP_URL', 'http://localhost:8000')}/confirm?token={token}"
    client().emails.send(
        from_=setting("EMAIL_FROM"),
        to=email,
        subject="Confirm your subscription",
        text=f"Confirm your subscription by opening this link: {link}\n\nIf you did not ask for this, ignore this email.",
        html=f'<p><a href="{link}">Confirm your subscription</a></p><p>If you did not ask for this, ignore this email.</p>',
        tag="double-optin",
    )
    print(f"Confirmation link sent to {email}")


def confirm(token: str) -> None:
    """Add the contact, with a consent statement, when the token is genuine and unexpired."""
    email = read_token(token, setting("DOUBLE_OPTIN_SECRET"))
    if email is None:
        sys.exit("This confirmation link is invalid or has expired. Ask for a new one.")
    try:
        result = client().contacts.upsert(
            email=email,
            consent_statement=f"{email} confirmed the newsletter subscription by opening the link sent to this address.",
            tags=["newsletter"],
        )
    except PrawnwireError as error:
        sys.exit(f"Could not add the contact: status {error.status}, code {error.code}")
    print(f"{'Added' if result['created'] else 'Updated'} {result['contact']['email']}")


if __name__ == "__main__":
    if len(sys.argv) == 3 and sys.argv[1] == "subscribe":
        subscribe(sys.argv[2])
    elif len(sys.argv) == 3 and sys.argv[1] == "confirm":
        confirm(sys.argv[2])
    else:
        sys.exit("Usage: double_optin.py subscribe EMAIL | confirm TOKEN")
