"""Send an email with two attachments: a file read from disk and one built in memory."""

from pathlib import Path

from _common import client, setting

ASSETS = Path(__file__).resolve().parent.parent / "assets"


def main() -> None:
    prawnwire = client()
    sent = prawnwire.emails.send(
        from_=setting("EMAIL_FROM"),
        to=setting("EMAIL_TO"),
        subject="Your report",
        text="The report is attached as a CSV file, with a short note.",
        attachments=[
            # `content` can be bytes (the client encodes them) or text you have already base64 encoded.
            {"filename": "report.csv", "content": (ASSETS / "report.csv").read_bytes(), "content_type": "text/csv"},
            {"filename": "note.txt", "content": "Thanks for reading.\n".encode(), "content_type": "text/plain"},
        ],
    )
    print(f"Sent {sent['message_id']}")


if __name__ == "__main__":
    main()
