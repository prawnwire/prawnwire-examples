#!/usr/bin/env bash
# Installs the app against the local prawnwire-laravel and prawnwire-php checkouts inside a composer:2 container,
# then runs the send route and the webhook route against a local mock of the Prawnwire API. No network call goes to
# Prawnwire and no real key is used.
#
#   ./test.sh
#   PRAWNWIRE_SDKS=/path/to/folder/holding/the/sdks ./test.sh   # the folder with prawnwire-php and prawnwire-laravel
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sdks="$(cd "${PRAWNWIRE_SDKS:-$here/../..}" && pwd)"
name="prawnwire-laravel-examples-$$"

# The Docker daemon here is rootless, so root in the container is this user on the host and files it writes belong
# to you. --network host lets the container reach the mock on 127.0.0.1 and lets the test reach the app.
docker run -d --init --name "$name" --cpus=3 --network host \
  -e HOME=/tmp -e COMPOSER_HOME=/tmp/composer -e COMPOSER_CACHE_DIR=/work/.composer-cache \
  -v "$here":/work -v "$sdks/prawnwire-php":/sdks/prawnwire-php:ro -v "$sdks/prawnwire-laravel":/sdks/prawnwire-laravel:ro \
  -w /work --entrypoint sleep composer:2 infinity >/dev/null
trap 'docker rm -f "$name" >/dev/null 2>&1' EXIT

# The manifest asks for the published packages. The test swaps in the local checkouts through a generated
# composer.test.json, so composer.json stays as shipped.
docker exec "$name" sh -ec "
  cp composer.json composer.test.json
  export COMPOSER=composer.test.json
  composer config repositories.prawnwire-php '{\"type\":\"path\",\"url\":\"/sdks/prawnwire-php\",\"options\":{\"symlink\":true,\"versions\":{\"prawnwire/prawnwire-php\":\"0.2.0\"}}}' --no-interaction
  composer config repositories.prawnwire-laravel '{\"type\":\"path\",\"url\":\"/sdks/prawnwire-laravel\",\"options\":{\"symlink\":true,\"versions\":{\"prawnwire/prawnwire-laravel\":\"0.2.0\"}}}' --no-interaction
  composer update --no-interaction --no-progress --quiet"

python3 test/suite.py "$name"
