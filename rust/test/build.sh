#!/bin/sh
# Runs inside the rust:1 container: format check, lints, then the build of every example and the app.
set -eu
if rustup component add rustfmt clippy > /dev/null 2>&1; then
  cargo fmt --check
  cargo clippy --all-targets -- -D warnings
else
  echo "rustfmt and clippy could not be installed here: skipping the format and lint checks"
fi
cargo build --examples --bins
