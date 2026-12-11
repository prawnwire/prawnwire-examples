"""Runs every example and app against a local mock of the Prawnwire API and checks each request it made.

Run it through ./test.sh, which starts the container and installs the packages first. The argument is the name of
the running container; the examples and apps run inside it, the mock and the checks run here.
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import harness as h  # noqa: E402

HERE = Path(__file__).resolve().parent.parent
WORK = "/work"


def main(container: str) -> None:
    mock = h.Mock()
    base_url = mock.start()
    suite = h.Suite(mock, "prawnwire-php")
    env = {
        "PRAWNWIRE_API_KEY": h.API_KEY,
        "PRAWNWIRE_BASE_URL": base_url,
        "PRAWNWIRE_WEBHOOK_SECRET": h.WEBHOOK_SECRET,
        "EMAIL_FROM": h.EMAIL_FROM,
        "EMAIL_TO": h.EMAIL_TO,
        "DOUBLE_OPTIN_SECRET": h.OPTIN_SECRET,
        "APP_URL": "http://localhost:8000",
        "APP_ENV": "prod",
    }
    runner = h.Runner(WORK, env, container)

    def example(name: str, *args: str, extra: dict[str, str] | None = None, ok: bool = True) -> str:
        done = runner.run(["php", f"examples/{name}.php", *args], extra)
        suite.check((done.returncode == 0) == ok, f"{name} {' '.join(args[:1])}".strip() + f" exits {'0' if ok else 'non-zero'}", done.stderr or done.stdout)
        return done.stdout

    try:
        h.check_examples(suite, example, HERE / "assets", "PHP")

        # The built-in server starts a fresh PHP process per request, so no app remembers an event id: dedupe is off.
        port = h.free_port()
        with runner.serve(["php", "-S", f"127.0.0.1:{port}", "examples/inbound.php"], port):
            h.check_webhook(suite, port, "/webhook", "inbound", dedupe=False)

        port = h.free_port()
        with runner.serve(["php", "-S", f"127.0.0.1:{port}", "-t", "plain_app"], port):
            h.check_app(suite, port, "plain_app", h.EMAIL_FROM, dedupe=False)

        port = h.free_port()
        with runner.serve(["php", "-S", f"127.0.0.1:{port}", "-t", "slim_app/public"], port):
            h.check_app(suite, port, "slim_app", h.EMAIL_FROM, dedupe=False)

        port = h.free_port()
        symfony = h.Runner(f"{WORK}/symfony_app", env, container)
        with symfony.serve(["php", "-S", f"127.0.0.1:{port}", "-t", "public"], port):
            h.check_app(suite, port, "symfony_app", h.EMAIL_FROM, dedupe=False)
    finally:
        mock.stop()
    suite.finish()


if __name__ == "__main__":
    main(sys.argv[1])
