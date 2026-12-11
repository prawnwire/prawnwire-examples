"""Settings for a Django project that needs no database and no apps: two JSON views."""

import os
from pathlib import Path

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent.parent.parent / ".env")

SECRET_KEY = os.environ.get("DJANGO_SECRET_KEY", "dev-only-secret-change-me")
DEBUG = os.environ.get("DJANGO_DEBUG") == "1"
ALLOWED_HOSTS = os.environ.get("DJANGO_ALLOWED_HOSTS", "127.0.0.1,localhost").split(",")

INSTALLED_APPS: list[str] = []
MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
]
ROOT_URLCONF = "django_project.urls"
WSGI_APPLICATION = "django_project.wsgi.application"
DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"
USE_TZ = True

# Prawnwire settings, read by django_project/views.py.
PRAWNWIRE_API_KEY = os.environ.get("PRAWNWIRE_API_KEY")
PRAWNWIRE_BASE_URL = os.environ.get("PRAWNWIRE_BASE_URL") or "https://api.prawnwire.com/v1"
PRAWNWIRE_WEBHOOK_SECRET = os.environ["PRAWNWIRE_WEBHOOK_SECRET"]
EMAIL_FROM = os.environ["EMAIL_FROM"]
