"""Runs every example and app against a local mock of the Prawnwire API and checks each request it made.

Run it through ./test.sh, which starts the container and installs the gems first. The argument is the name of
the running container; the examples and apps run inside it, the mock and the checks run here.
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import harness as h  # noqa: E402

HERE = Path(__file__).resolve().parent.parent
WORK = "/work"


def main(container: str) -> None:
    mock = h.Mock()
    base_url = mock.start()
    suite = h.Suite(mock, "prawnwire-ruby")
    env = {
        "PRAWNWIRE_API_KEY": h.API_KEY,
        "PRAWNWIRE_BASE_URL": base_url,
        "PRAWNWIRE_WEBHOOK_SECRET": h.WEBHOOK_SECRET,
        "EMAIL_FROM": h.EMAIL_FROM,
        "EMAIL_TO": h.EMAIL_TO,
        "DOUBLE_OPTIN_SECRET": h.OPTIN_SECRET,
        "APP_URL": "http://localhost:8000",
        "BUNDLE_GEMFILE": "Gemfile.test",
    }
    runner = h.Runner(WORK, env, container)

    def example(name: str, *args: str, extra: dict[str, str] | None = None, ok: bool = True) -> str:
        done = runner.run(["bundle", "exec", "ruby", f"examples/{name}.rb", *args], extra)
        suite.check((done.returncode == 0) == ok, f"{name} {' '.join(args[:1])}".strip() + f" exits {'0' if ok else 'non-zero'}", done.stderr or done.stdout)
        return done.stdout

    try:
        h.check_examples(suite, example, HERE / "assets", "Ruby")

        # The inbound example is a server of its own.
        port = h.free_port()
        with runner.serve(["bundle", "exec", "ruby", "examples/inbound.rb"], port, {"PORT": str(port)}):
            h.check_webhook(suite, port, "/webhook", "inbound")

        port = h.free_port()
        sinatra = h.Runner(f"{WORK}/sinatra_app", env, container)
        with sinatra.serve(["bundle", "exec", "ruby", "app.rb"], port, {"PORT": str(port)}):
            h.check_app(suite, port, "sinatra_app", h.EMAIL_FROM)

        port = h.free_port()
        rails = h.Runner(f"{WORK}/rails_app", env, container)
        with rails.serve(["bundle", "exec", "rackup", "config.ru", "--host", "127.0.0.1", "--port", str(port)], port):
            h.check_app(suite, port, "rails_app", h.EMAIL_FROM, answer_key="status", send_body={"TextBody": re.compile(r"^Hi Grace\s*$")})   # the ERB view ends the text with a newline
    finally:
        mock.stop()
    suite.finish()


if __name__ == "__main__":
    main(sys.argv[1])
