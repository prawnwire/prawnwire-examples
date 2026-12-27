"""Send a message with a template: write the template once, then send it with the values for each message.

Run once with --create to make the template. Its alias is "receipt".
"""

import sys

from _common import client, setting
from prawnwire import PrawnwireError


def main() -> None:
    prawnwire = client()
    try:
        if "--create" in sys.argv:
            prawnwire.templates.create(
                name="Receipt",
                alias_="receipt",
                subject="Receipt {{receipt_id}}",
                html_body="<p>Hi {{name}}, thanks for your order {{receipt_id}}.</p>",
                text_body="Hi {{name}}, thanks for your order {{receipt_id}}.",
            )
            print("Created the receipt template")

        # The keys of template_model are yours and are never renamed. A value the template writes outside any
        # section is required: leave receipt_id out and the API refuses with code 1120.
        sent = prawnwire.emails.send_with_template(
            from_=setting("EMAIL_FROM"),
            to=setting("EMAIL_TO"),
            template_alias="receipt",
            template_model={"name": "Grace", "receipt_id": "R-1042", "items": [{"title": "Seat", "price": "$5"}]},
            tag="with-template",
        )
    except PrawnwireError as error:
        sys.exit(f"The API refused the message: status {error.status}, code {error.code}: {error.message}")
    print(f"Sent {sent['message_id']} at {sent['submitted_at']}")


if __name__ == "__main__":
    main()
