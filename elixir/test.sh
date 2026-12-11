#!/usr/bin/env bash
# Builds every example against the local Elixir SDK inside Docker, starts a mock of
# the Prawnwire API, runs every example and app route against it, and fails
# unless each request was the expected one. No network call goes to Prawnwire.
#
#   ./test.sh
#
# Needs Docker. The SDK is read from ../../prawnwire-elixir (override with SDK_DIR).
# Hex packages and the Hex client live in named Docker volumes.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sdk="$(cd "${SDK_DIR:-$here/../../prawnwire-elixir}" && pwd)"
name="prawnwire-examples-elixir-test-$$"

cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM

docker run --rm --name "$name" --cpus=3 \
  -v "$here":/src:ro \
  -v "$sdk":/sdk:ro \
  -v prawnwire-examples-elixir-hex:/root/.hex \
  -v prawnwire-examples-elixir-mix:/root/.mix \
  elixir:1.17 bash -euo pipefail -c '
    mix local.hex --force --if-missing >/dev/null
    mix local.rebar --force --if-missing >/dev/null

    # The examples declare the published package ({:prawnwire, "~> 0.1.0"}). Point the
    # copy at a copy of the local checkout, so neither the examples nor the checkout
    # is written to.
    mkdir /sdk-build && cp -r /sdk/. /sdk-build
    rm -rf /sdk-build/_build /sdk-build/deps /sdk-build/.mix /sdk-build/.hex

    mkdir /work && cp -r /src/. /work && cd /work
    sed -i "s|{:prawnwire, \"~> 0.1.0\"}|{:prawnwire, path: \"/sdk-build\"}|" mix.exs phoenix_app/mix.exs
    grep -q "/sdk-build" mix.exs && grep -q "/sdk-build" phoenix_app/mix.exs

    for project in . phoenix_app e2e; do
      (cd "$project" && mix deps.get && mix compile --warnings-as-errors)
    done

    cd e2e && mix run -e "System.halt(E2E.run(\"/work\"))"
  '
