#!/usr/bin/env bash
# Checks the TypeScript and JavaScript apps in this folder against a local mock of the Prawnwire API.
#
# For each app it installs the dependencies with the local copy of the `prawnwire` package, type checks (TypeScript),
# builds, starts the built app on a free port, and runs every route against the mock (test/check-routes.mjs).
# It fails unless every route answered as expected and sent exactly the requests it should. It makes no network
# calls to Prawnwire and needs no real key. Everything it installs and builds lives in a temporary folder that is
# removed when it ends, so this folder is left as it was.
#
#   ./test.sh                    both apps
#   VARIANTS=typescript ./test.sh   one app
#   PRAWNWIRE_SDK_DIR=/path/to/prawnwire-node ./test.sh   another copy of the Node SDK
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SDK_DIR="${PRAWNWIRE_SDK_DIR:-$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)/prawnwire-node}"
VARIANTS="${VARIANTS:-typescript javascript}"

# What differs between frameworks (see README.md): how to check, build and start, and where the routes are.
SETUP='mkdir "$WORK/bin" && corepack enable yarn --install-directory "$WORK/bin" && export PATH="$WORK/bin:$PATH" COREPACK_ENABLE_DOWNLOAD_PROMPT=0 YARN_ENABLE_GLOBAL_CACHE=false YARN_ENABLE_TELEMETRY=0 REDWOOD_DISABLE_TELEMETRY=1'
PKG_DIR="api"
INSTALL="yarn install"
TYPECHECK="npm run typecheck"
TYPECHECK_JS=""
BUILD="npm run build"
export APP_START='npm run start --silent -- --webPort "$PORT" --apiPort "$API_PORT" --webHost 127.0.0.1 --apiHost 127.0.0.1'
export ROUTE_MAP='{"send":"/.redwood/functions/send","sendBatch":"/.redwood/functions/sendBatch","sendTemplate":"/.redwood/functions/sendTemplate","events":"/.redwood/functions/events","sendAttachment":"/.redwood/functions/sendAttachment","sendCid":"/.redwood/functions/sendCid","sendUnthreaded":"/.redwood/functions/sendUnthreaded","domains":"/.redwood/functions/domains","subscribe":"/.redwood/functions/doubleOptinSubscribe","confirm":"/.redwood/functions/doubleOptinConfirm","contacts":"/.redwood/functions/contacts","webhook":"/.redwood/functions/webhook"}'
export INDEX_CHECK="links"
# Fastify, inside Redwood, answers 400 to a body that is not JSON before any function runs.
export FRAMEWORK_REJECTS_BAD_JSON=1

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
trap 'exit 130' INT TERM
eval "$SETUP"

echo "==> packing the local prawnwire package from $SDK_DIR"
mkdir "$WORK/sdk"
tar -C "$SDK_DIR" --exclude=node_modules --exclude=dist --exclude='*.tgz' -cf - . | tar -C "$WORK/sdk" -xf -
ln -s "$SDK_DIR/node_modules" "$WORK/sdk/node_modules"
(cd "$WORK/sdk" && ./node_modules/.bin/tsup >/dev/null && npm pack --silent --pack-destination "$WORK" >/dev/null)
TARBALL="$(ls "$WORK"/prawnwire-*.tgz)"

for variant in $VARIANTS; do
  echo
  echo "==> $variant: install"
  APP="$WORK/app-$variant"
  mkdir "$APP"
  tar -C "$HERE/$variant" --exclude=node_modules --exclude=.env -cf - . | tar -C "$APP" -xf -
  (
    cd "$APP"
    (cd "$PKG_DIR" && npm pkg set "dependencies.prawnwire=file:$TARBALL" >/dev/null)
    eval "$INSTALL"
    echo "==> $variant: type check"
    if [ "$variant" = typescript ]; then
      eval "$TYPECHECK"
    elif [ -n "$TYPECHECK_JS" ]; then
      eval "$TYPECHECK_JS"
    else
      echo "(plain JavaScript: nothing to type check, the build parses every file)"
    fi
    echo "==> $variant: build"
    eval "$BUILD"
  )
  echo "==> $variant: routes"
  APP_DIR="$APP" node "$HERE/test/check-routes.mjs"
done

echo
echo "PASS: every route of $VARIANTS answered as expected against the mock"
