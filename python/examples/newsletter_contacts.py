"""Newsletter contacts: add one with a consent statement, look it up, tag it.

Needs a key with `contacts:write` and `contacts:read`, and an organization with Newsletters turned on.
"""

from _common import client, setting


def main() -> None:
    prawnwire = client()
    email = setting("EMAIL_TO")

    # A new contact needs a consent statement: say how and when this person agreed to hear from you.
    result = prawnwire.contacts.upsert(
        email=email,
        name="Grace Example",
        consent_statement="Ticked the newsletter box on the sign-up form.",
        tags=["newsletter"],
    )
    print(f"{'Created' if result['created'] else 'Updated'} {result['contact']['email']}")

    page = prawnwire.contacts.list(email=email)  # a lookup by email; `total` is None for it
    print(f"Found {len(page['contacts'])} contact(s) for {email}")

    contact = prawnwire.contacts.add_tag(email=email, tag="welcome-series")
    print(f"Tags: {', '.join(contact['tags'])}")


if __name__ == "__main__":
    main()
