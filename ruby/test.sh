#!/usr/bin/env bash
# Installs the examples and both apps against the local prawnwire-ruby checkout inside a ruby:3.3 container, then
# runs every example and app route against a local mock of the Prawnwire API. No network call goes to Prawnwire
# and no real key is used.
#
#   ./test.sh
#   PRAWNWIRE_RUBY_SDK=/path/to/prawnwire-ruby ./test.sh
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sdk="$(cd "${PRAWNWIRE_RUBY_SDK:-$here/../../prawnwire-ruby}" && pwd)"
name="prawnwire-ruby-examples-$$"

# The Docker daemon here is rootless, so root in the container is this user on the host and files it writes belong
# to you. --network host lets the container reach the mock on 127.0.0.1 and lets the test reach the apps.
docker run -d --init --name "$name" --cpus=3 --network host \
  -e HOME=/tmp -e BUNDLE_PATH=/work/vendor/bundle -e BUNDLE_APP_CONFIG=/tmp/bundle \
  -v "$here":/work -v "$sdk":/sdks/prawnwire-ruby:ro -w /work \
  ruby:3.3 sleep infinity >/dev/null
trap 'docker rm -f "$name" >/dev/null 2>&1' EXIT

# The manifests ask for the published gem. The test swaps in the local checkout in a generated Gemfile.test.
for dir in . sinatra_app rails_app; do
  docker exec -w "/work/$dir" "$name" bash -ec "
    sed \"s|^gem 'prawnwire'.*|gem 'prawnwire', path: '/sdks/prawnwire-ruby'|\" Gemfile > Gemfile.test
    BUNDLE_GEMFILE=Gemfile.test bundle install --quiet"
done

python3 test/suite.py "$name"
