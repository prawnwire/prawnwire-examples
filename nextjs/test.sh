#!/usr/bin/env bash
# Installs the examples against the local copy of the Node SDK, type checks and builds them, starts the
# built app and runs every route against a local mock of the Prawnwire API.
# It makes no network call to Prawnwire and uses no real key. Needs Node 22 and npm.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
sdk=${PRAWNWIRE_NODE_SDK:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/prawnwire-node}
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
export NEXT_TELEMETRY_DISABLED=1

# The SDK is not published yet: pack a temporary copy of it (never the folder itself).
mkdir "$work/sdk"
(cd "$sdk" && tar --exclude=node_modules --exclude='*.tgz' -cf - .) | tar -xf - -C "$work/sdk"
(cd "$work/sdk" && npm pack --silent --pack-destination "$work" > /dev/null)
tarball=$(ls "$work"/prawnwire-*.tgz)

for variant in typescript javascript; do
  echo "== $variant"
  # Work in a copy so that node_modules and .next never land in this folder.
  cp -r "$here/$variant" "$work/$variant"
  (
    cd "$work/$variant"
    sed -i "s#\"prawnwire\": \"[^\"]*\"#\"prawnwire\": \"file:$tarball\"#" package.json
    npm install --no-audit --no-fund --loglevel=error
    npm run --silent build
    [ "$variant" = typescript ] && npm run --silent typecheck
    TARGET="$work/$variant" node "$here/test/run.mjs"
  )
done
echo "All checks passed"
