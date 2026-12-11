"""Send several messages in one request and handle a batch where some are accepted and some refused.

`send_batch` answers HTTP 200 whenever the request itself is fine, with one result per message in the order you
sent them. A refused message does not raise: its result has `ok` set to False and an `error_code`.
"""

from _common import client, setting


def main() -> None:
    prawnwire = client()
    sender = setting("EMAIL_FROM")
    recipient = setting("EMAIL_TO")

    messages = [
        {"from_": sender, "to": recipient, "subject": "Batch 1 of 3", "text": "The first message."},
        # A stand-in for any message the API refuses: this sender is not on a verified domain.
        {"from_": "Nobody <nobody@unverified.example.net>", "to": recipient, "subject": "Batch 2 of 3", "text": "Refused."},
        {"from_": sender, "to": recipient, "subject": "Batch 3 of 3", "text": "The third message."},
    ]

    results = prawnwire.emails.send_batch(messages)

    sent, refused = [], []
    for message, result in zip(messages, results):
        if result["ok"]:
            sent.append(result["message_id"])
            print(f"sent    {message['subject']}: {result['message_id']}")
        else:
            refused.append(message)
            print(f"refused {message['subject']}: code {result['error_code']}: {result['message']}")

    print(f"{len(sent)} sent, {len(refused)} refused")
    # Retry or report `refused` yourself: the accepted messages are already on their way, and sending the
    # whole batch again would deliver them twice.


if __name__ == "__main__":
    main()
