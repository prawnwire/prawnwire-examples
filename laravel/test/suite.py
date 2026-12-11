"""Drives the Laravel app against a local mock of the Prawnwire API and checks each request it made.

Run it through ./test.sh, which starts the container and installs the packages first. The argument is the name of
the running container; the app runs inside it, the mock and the checks run here.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import harness as h  # noqa: E402

WORK = "/work"
APP_KEY = "base64:MDEyMzQ1Njc4OWFiY2RlZjAxMjM0NTY3ODlhYmNkZWY="


def main(container: str) -> None:
    mock = h.Mock()
    base_url = mock.start()
    suite = h.Suite(mock, "prawnwire-php")  # the Laravel package sends through prawnwire-php
    env = {
        "APP_ENV": "production",
        "APP_DEBUG": "false",
        "APP_KEY": APP_KEY,
        "LOG_CHANNEL": "stderr",
        "CACHE_STORE": "file",
        "MAIL_MAILER": "prawnwire",
        "MAIL_FROM_ADDRESS": "ada@example.com",
        "MAIL_FROM_NAME": "Ada Example",
        "PRAWNWIRE_API_KEY": h.API_KEY,
        "PRAWNWIRE_BASE_URL": base_url,
        "PRAWNWIRE_WEBHOOK_SECRET": h.WEBHOOK_SECRET,
    }
    runner = h.Runner(WORK, env, container)
    try:
        port = h.free_port()
        with runner.serve(["php", "-S", f"127.0.0.1:{port}", "-t", "public"], port):
            h.check_app(
                suite,
                port,
                "laravel_app",
                re.compile(r'^"?Ada Example"? <ada@example\.com>$'),
                webhook_path="/prawnwire/webhook",
                invalid_statuses=(422,),
                bad_status=403,
                malformed_status=400,  # the package refuses a signed body that is not an event as a bad request
                send_body={
                    "TextBody": re.compile(r"^Hi Grace\s*$"),
                    "HtmlBody": re.compile("<p>Hi Grace</p>"),
                    "Tag": "laravel-app",
                    "Metadata": {"source": "send-route"},
                },
            )
    finally:
        mock.stop()
    suite.finish()


if __name__ == "__main__":
    main(sys.argv[1])
