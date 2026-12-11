#!/usr/bin/env bash
# Builds every example against the local Go SDK inside Docker, starts a mock of
# the Prawnwire API, runs every example and app route against it, and fails
# unless each request was the expected one. No network call goes to Prawnwire.
#
#   ./test.sh
#
# Needs Docker. The SDK is read from ../../prawnwire-go (override with SDK_DIR).
# Downloaded modules and the build cache live in named Docker volumes.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sdk="$(cd "${SDK_DIR:-$here/../../prawnwire-go}" && pwd)"
name="prawnwire-examples-go-test-$$"

cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM

docker run --rm --name "$name" --cpus=3 \
  -v "$here":/src:ro \
  -v "$sdk":/sdk:ro \
  -v prawnwire-examples-go-mod:/go/pkg/mod \
  -v prawnwire-examples-go-build:/root/.cache/go-build \
  golang:1.24 bash -euo pipefail -c '
    # Work on a copy: the examples declare the published SDK, and only this copy
    # points it at the local checkout.
    mkdir /work && cp -r /src/. /work && cd /work
    go mod edit -replace github.com/prawnwire/prawnwire-go=/sdk
    go mod tidy
    go vet ./...
    mkdir /tmp/bin
    go build -o /tmp/bin ./...
    /tmp/bin/e2e /tmp/bin
  '
