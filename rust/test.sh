#!/usr/bin/env bash
# Builds the examples and the Axum app in Docker (rust:1, 3 CPUs, the prawnwire-cargo volume) against the local
# copy of the Rust SDK, then runs every example and every route against a local mock of the Prawnwire API.
# It makes no network call to Prawnwire and uses no real key. Needs Docker and Node 22 (for the mock and the checks).
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
sdk=${PRAWNWIRE_RUST_SDK:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/prawnwire-rust}
work=$(mktemp -d)
export RUST_WORK="$work/app"

cleanup() {
  # Containers run as root, so they remove what they wrote. Then no container, process or file is left.
  docker ps -aq --filter label=prawnwire-rust-test | xargs -r docker rm -f > /dev/null
  docker run --rm -v "$work:/w" rust:1 rm -rf /w/app > /dev/null 2>&1 || true
  rm -rf "$work"
}
trap cleanup EXIT

# Build in a copy so that target/ and Cargo.lock never land in this folder.
mkdir "$work/app"
(cd "$here" && tar --exclude=target --exclude=Cargo.lock --exclude=.env -cf - .) | tar -xf - -C "$work/app"

# The crate is not published yet: patch it to the local SDK, which is mounted read only.
mkdir "$work/app/.cargo"
printf '[patch.crates-io]\nprawnwire = { path = "/sdk" }\n' > "$work/app/.cargo/config.toml"

docker run --rm --init --cpus=3 --label prawnwire-rust-test \
  -v prawnwire-cargo:/usr/local/cargo/registry -v "$work/app:/work" -v "$sdk:/sdk:ro" -w /work \
  -e CARGO_TERM_COLOR=never -e CARGO_TARGET_DIR=/work/target \
  rust:1 sh test/build.sh

TARGET="$work/app" node "$here/test/run.mjs"
echo "All checks passed"
