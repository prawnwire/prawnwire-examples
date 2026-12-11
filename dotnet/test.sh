#!/usr/bin/env bash
# Builds every example against the local .NET SDK inside Docker, starts a mock of
# the Prawnwire API, runs every example and app route against it, and fails
# unless each request was the expected one. No network call goes to Prawnwire.
#
#   ./test.sh
#
# Needs Docker. The SDK is read from ../../prawnwire-dotnet (override with SDK_DIR).
# The NuGet cache lives in a named Docker volume.
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
sdk="$(cd "${SDK_DIR:-$here/../../prawnwire-dotnet}" && pwd)"
name="prawnwire-examples-dotnet-test-$$"

cleanup() { docker rm -f "$name" >/dev/null 2>&1 || true; }
trap cleanup EXIT INT TERM

docker run --rm --name "$name" --cpus=3 \
  -e DOTNET_NOLOGO=1 -e DOTNET_CLI_TELEMETRY_OPTOUT=1 \
  -v "$here":/src:ro \
  -v "$sdk":/sdk:ro \
  -v prawnwire-examples-dotnet-nuget:/root/.nuget/packages \
  mcr.microsoft.com/dotnet/sdk:8.0 bash -euo pipefail -c '
    # The examples declare the published package (Prawnwire 0.1.0). Pack the local
    # checkout, from a copy so the checkout itself is never written to, and make that
    # the only source for that one package.
    mkdir /sdk-build /pkgs && cp -r /sdk/. /sdk-build
    find /sdk-build -type d \( -name bin -o -name obj \) -prune -exec rm -rf {} +
    dotnet pack /sdk-build/src/Prawnwire -c Release -o /pkgs -v quiet
    rm -rf /root/.nuget/packages/prawnwire   # a cached 0.1.0 from an earlier run would hide changes

    mkdir /work && cp -r /src/. /work && cd /work
    cat > nuget.config <<EOF
<configuration>
  <packageSources>
    <clear />
    <add key="local" value="/pkgs" />
    <add key="nuget.org" value="https://api.nuget.org/v3/index.json" />
  </packageSources>
  <packageSourceMapping>
    <packageSource key="local"><package pattern="Prawnwire" /></packageSource>
    <packageSource key="nuget.org"><package pattern="*" /></packageSource>
  </packageSourceMapping>
</configuration>
EOF
    dotnet build Examples.sln -c Release -v quiet
    dotnet E2E/bin/Release/net8.0/E2E.dll /work
  '
