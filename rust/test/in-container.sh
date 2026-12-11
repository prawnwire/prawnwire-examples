#!/usr/bin/env bash
# Runs a program that cargo built, inside the same container image that built it (the host's libc may differ).
# The program sees the host's network, so it reaches the mock on 127.0.0.1. Only the variables the examples read are passed.
set -euo pipefail
exec docker run --rm --init --cpus=3 --network host --label prawnwire-rust-test \
  -v "$RUST_WORK:/work:ro" -w /work \
  -e PRAWNWIRE_API_KEY -e PRAWNWIRE_BASE_URL -e EMAIL_FROM -e EMAIL_TO -e PRAWNWIRE_WEBHOOK_SECRET \
  -e DOUBLE_OPTIN_SECRET -e APP_URL -e OPTIN_TTL_SECONDS -e PORT \
  rust:1 "$@"
