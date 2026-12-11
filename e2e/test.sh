#!/usr/bin/env bash
# Installs the project against the local copy of the Node SDK, type checks and builds the app, then runs the
# Playwright suite against it with a local mock of the Prawnwire API (no network call to Prawnwire, no real key).
# Needs Node 22 and npm. Playwright uses the Chromium at PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH; no browser is downloaded.
set -euo pipefail

here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)
sdk=${PRAWNWIRE_NODE_SDK:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/prawnwire-node}
export PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH=${PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH:-}
export PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 NEXT_TELEMETRY_DISABLED=1
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT

# The SDK is not published yet: pack a temporary copy of it (never the folder itself).
mkdir "$work/sdk"
(cd "$sdk" && tar --exclude=node_modules --exclude='*.tgz' -cf - .) | tar -xf - -C "$work/sdk"
(cd "$work/sdk" && npm pack --silent --pack-destination "$work" > /dev/null)
tarball=$(ls "$work"/prawnwire-*.tgz)

# Work in a copy so that node_modules, .next and test results never land in this folder.
cp -r "$here/typescript" "$work/typescript"
cd "$work/typescript"
sed -i "s#\"prawnwire\": \"[^\"]*\"#\"prawnwire\": \"file:$tarball\"#" package.json
npm install --no-audit --no-fund --loglevel=error
npm run --silent build
npm run --silent typecheck
TARGET="$work/typescript" node "$here/test/run.mjs"
echo "All checks passed"
