"""Shared setup for the examples: read .env, build the client, read a required setting."""

from __future__ import annotations

import os
import sys

from dotenv import load_dotenv
from prawnwire import Prawnwire

load_dotenv()


def client() -> Prawnwire:
    """A client for PRAWNWIRE_API_KEY. PRAWNWIRE_BASE_URL, when set, points it at another API (a local mock, say)."""
    base_url = os.environ.get("PRAWNWIRE_BASE_URL")
    return Prawnwire(base_url=base_url) if base_url else Prawnwire()


def setting(name: str) -> str:
    """A required setting from the environment, or a clear exit."""
    value = os.environ.get(name, "").strip()
    if not value:
        sys.exit(f"Set {name} in .env or the environment (see .env.example).")
    return value
