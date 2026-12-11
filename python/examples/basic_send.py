"""Send one email with a text and an HTML body, a tag and some metadata."""

import sys

from _common import client, setting
from prawnwire import PrawnwireError


def main() -> None:
    prawnwire = client()
    try:
        sent = prawnwire.emails.send(
            from_=setting("EMAIL_FROM"),
            to=setting("EMAIL_TO"),
            subject="Hello from Prawnwire",
            text="This message was sent with the Prawnwire Python client.",
            html="<p>This message was sent with the <strong>Prawnwire</strong> Python client.</p>",
            tag="basic-send",
            metadata={"example": "basic_send"},
        )
    except PrawnwireError as error:
        sys.exit(f"The API refused the message: status {error.status}, code {error.code}: {error.message}")
    print(f"Sent {sent['message_id']} at {sent['submitted_at']}")


if __name__ == "__main__":
    main()
