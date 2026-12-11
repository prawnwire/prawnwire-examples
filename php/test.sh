#!/usr/bin/env bash
# Installs the examples and the apps against the local prawnwire-php checkout inside a composer:2 container, then
# runs every example and app route against a local mock of the Prawnwire API. No network call goes to Prawnwire
# and no real key is used.
#
#   ./test.sh
#   PRAWNWIRE_PHP_SDK=/path/to/prawnwire-php ./test.sh
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sdk="$(cd "${PRAWNWIRE_PHP_SDK:-$here/../../prawnwire-php}" && pwd)"
name="prawnwire-php-examples-$$"

# The Docker daemon here is rootless, so root in the container is this user on the host and files it writes belong
# to you. --network host lets the container reach the mock on 127.0.0.1 and lets the test reach the apps.
docker run -d --init --name "$name" --cpus=3 --network host \
  -e HOME=/tmp -e COMPOSER_HOME=/tmp/composer -e COMPOSER_CACHE_DIR=/work/.composer-cache \
  -v "$here":/work -v "$sdk":/sdks/prawnwire-php:ro -w /work \
  --entrypoint sleep composer:2 infinity >/dev/null
trap 'docker rm -f "$name" >/dev/null 2>&1' EXIT

# The manifests ask for the published package. The test swaps in the local checkout through a generated
# composer.test.json, so composer.json stays as shipped.
repository='{"type":"path","url":"/sdks/prawnwire-php","options":{"symlink":true,"versions":{"prawnwire/prawnwire-php":"0.1.0"}}}'
for dir in . symfony_app; do
  docker exec -w "/work/$dir" "$name" sh -ec "
    cp composer.json composer.test.json
    COMPOSER=composer.test.json composer config repositories.prawnwire-php '$repository' --no-interaction
    COMPOSER=composer.test.json composer update --no-interaction --no-progress --quiet"
done

python3 test/suite.py "$name"
