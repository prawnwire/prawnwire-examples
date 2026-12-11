"""Runs every example and app against a local mock of the Prawnwire API and checks each request it made.

Run it through ./test.sh, which installs the packages first.
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

import harness as h  # noqa: E402

ROOT = Path(__file__).resolve().parent.parent
PYTHON = str(ROOT / ".venv" / "bin" / "python")


def main() -> None:
    mock = h.Mock()
    base_url = mock.start()
    suite = h.Suite(mock, "prawnwire-python")
    env = {
        "PRAWNWIRE_API_KEY": h.API_KEY,
        "PRAWNWIRE_BASE_URL": base_url,
        "PRAWNWIRE_WEBHOOK_SECRET": h.WEBHOOK_SECRET,
        "EMAIL_FROM": h.EMAIL_FROM,
        "EMAIL_TO": h.EMAIL_TO,
        "DOUBLE_OPTIN_SECRET": h.OPTIN_SECRET,
        "APP_URL": "http://localhost:8000",
        "PYTHONDONTWRITEBYTECODE": "1",
    }
    runner = h.Runner(str(ROOT), env)

    def example(name: str, *args: str, extra: dict[str, str] | None = None, ok: bool = True) -> str:
        done = runner.run([PYTHON, f"examples/{name}.py", *args], extra)
        suite.check((done.returncode == 0) == ok, f"{name} {' '.join(args[:1])}".strip() + f" exits {'0' if ok else 'non-zero'}", done.stderr or done.stdout)
        return done.stdout

    try:
        h.check_examples(suite, example, ROOT / "assets", "Python")

        # The inbound example is a server of its own.
        port = h.free_port()
        with runner.serve([PYTHON, "examples/inbound.py"], port, {"PORT": str(port)}):
            h.check_webhook(suite, port, "/webhook", "inbound")

        apps = {
            "flask_app": ([PYTHON, "-m", "flask", "--app", "app", "run", "--host", "127.0.0.1", "--port", "{port}"], (400,)),
            "fastapi_app": ([PYTHON, "-m", "uvicorn", "main:app", "--host", "127.0.0.1", "--port", "{port}"], (422,)),
            "django_app": ([PYTHON, "manage.py", "runserver", "127.0.0.1:{port}", "--noreload"], (400,)),
        }
        for name, (argv, invalid) in apps.items():
            port = h.free_port()
            with h.Runner(str(ROOT / name), env).serve([part.format(port=port) for part in argv], port):
                h.check_app(suite, port, name, h.EMAIL_FROM, invalid_statuses=invalid)
    finally:
        mock.stop()
    suite.finish()


if __name__ == "__main__":
    main()
