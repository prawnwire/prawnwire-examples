"""Record an event for a contact, with an idempotency key.

Needs a key with `events:write`, and an organization with Newsletters turned on.
"""

import sys

from _common import client, setting
from prawnwire import PrawnwireError


def main() -> None:
    prawnwire = client()
    email = sys.argv[1] if len(sys.argv) > 1 else setting("EMAIL_TO")
    try:
        # An event is about a contact, found by email or by your own user id. The same idempotency key records the
        # event once, so a retry is safe.
        event = prawnwire.events.send(
            name="plan_upgraded",
            email=email,
            properties={"plan": "pro", "seat_count": 5},
            idempotency_key=f"plan-upgraded-{email}",
        )
    except PrawnwireError as error:
        sys.exit(f"The API refused the event: status {error.status}, code {error.code}: {error.message}")
    print(f"Recorded {event['name']} for contact {event['contact_id']}")


if __name__ == "__main__":
    main()
