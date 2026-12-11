#!/usr/bin/env bash
# Installs the examples against the local prawnwire-python checkout, then runs every example and app against a
# local mock of the Prawnwire API. No network call goes to Prawnwire and no real key is used.
#
#   ./test.sh
#   PRAWNWIRE_PYTHON_SDK=/path/to/prawnwire-python ./test.sh
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sdk="$(cd "${PRAWNWIRE_PYTHON_SDK:-$here/../../prawnwire-python}" && pwd)"
cd "$here"

# The manifest asks for the published package. The test swaps in the local checkout with an override file.
overrides="$(mktemp)"
trap 'rm -f "$overrides"' EXIT
echo "prawnwire @ file://$sdk" >"$overrides"

uv venv --quiet --allow-existing .venv
uv pip install --quiet --python .venv/bin/python --reinstall-package prawnwire -r requirements.txt --override "$overrides"

.venv/bin/python test/suite.py
