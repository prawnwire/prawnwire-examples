#!/usr/bin/env bash
# Builds every example against the local Java SDK inside Docker, starts a mock of
# the Prawnwire API, runs every example and app route against it, and fails
# unless each request was the expected one. No network call goes to Prawnwire.
#
#   ./test.sh
#
# Needs Docker. The SDK is read from ../../prawnwire-java (override with SDK_DIR).
# Maven's repository lives in a named Docker volume.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sdk="$(cd "${SDK_DIR:-$here/../../prawnwire-java}" && pwd)"
name="prawnwire-examples-java-test-$$"

cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM

docker run --rm --name "$name" --cpus=3 \
  -v "$here":/src:ro \
  -v "$sdk":/sdk:ro \
  -v prawnwire-examples-java-m2:/root/.m2 \
  maven:3.9-eclipse-temurin-21 bash -euo pipefail -c '
    # The examples declare the published SDK (com.prawnwire:prawnwire-java:0.1.0).
    # Install the local checkout under those coordinates, from a copy so the
    # checkout itself is never written to.
    mkdir /sdk-build && cp -r /sdk/. /sdk-build && rm -rf /sdk-build/target /sdk-build/consumer
    (cd /sdk-build && mvn -B -q install -DskipTests -Dmaven.javadoc.skip=true)

    mkdir /work && cp -r /src/. /work && cd /work
    mvn -B -q install
    java -cp "e2e/target/classes:e2e/target/lib/*" e2e.Main /work
  '
