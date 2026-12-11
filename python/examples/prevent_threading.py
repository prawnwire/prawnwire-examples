"""Stop Gmail from folding a series of similar messages into one conversation.

Gmail groups messages that share a subject and recipients. A unique `X-Entity-Ref-ID` header on every message
makes each one look new to it, so each lands in its own thread. Use it for notifications that repeat, such as
"New comment" or "Build finished".
"""

import uuid

from _common import client, setting


def main() -> None:
    prawnwire = client()
    for number in (1, 2):
        sent = prawnwire.emails.send(
            from_=setting("EMAIL_FROM"),
            to=setting("EMAIL_TO"),
            subject="Build finished",  # the same subject on purpose
            text=f"Build number {number} finished.",
            headers={"X-Entity-Ref-ID": str(uuid.uuid4())},
        )
        print(f"Sent {sent['message_id']}")


if __name__ == "__main__":
    main()
