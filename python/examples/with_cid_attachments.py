"""Embed an image in the HTML body with a Content-ID, so the mail shows it inline."""

from pathlib import Path

from _common import client, setting

LOGO = Path(__file__).resolve().parent.parent / "assets" / "logo.png"


def main() -> None:
    prawnwire = client()
    sent = prawnwire.emails.send(
        from_=setting("EMAIL_FROM"),
        to=setting("EMAIL_TO"),
        subject="An inline image",
        text="This message has an inline logo. Use an HTML capable mail app to see it.",
        # `cid:logo` points at the attachment whose content_id is "logo".
        html='<p>Here is our logo:</p><p><img src="cid:logo" alt="Logo" width="48" height="48"></p>',
        attachments=[
            {"filename": "logo.png", "content": LOGO.read_bytes(), "content_type": "image/png", "content_id": "logo"},
        ],
    )
    print(f"Sent {sent['message_id']}")


if __name__ == "__main__":
    main()
