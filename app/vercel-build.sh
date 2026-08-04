#!/usr/bin/env bash
#
# Vercel build step for the Flutter PWA.
#
# The API origin is a compile-time constant (String.fromEnvironment in
# lib/core/api_config.dart), so it must be present now — there is no runtime
# env var to correct afterwards. A missing or malformed value must fail the
# build rather than ship a PWA that quietly calls 127.0.0.1.

set -euo pipefail

FLUTTER_DIR="${FLUTTER_DIR:-$HOME/flutter}"
export PATH="$FLUTTER_DIR/bin:$PATH"

if [ -z "${API_BASE_URL:-}" ]; then
  cat >&2 <<'MSG'

BUILD STOPPED: API_BASE_URL is not set.

The API origin is compiled into the bundle, so it must exist at build time.
  Vercel -> Settings -> Environment Variables
  Add:  API_BASE_URL = https://silicon-api.onrender.com
Tick Production, Preview and Development, then redeploy.

Note the name: API_BASE_URL, not VITE_API_URL (that one is the web portal's).

MSG
  exit 1
fi

case "$API_BASE_URL" in
  http://*|https://*) ;;
  *)
    cat >&2 <<MSG

BUILD STOPPED: API_BASE_URL is "$API_BASE_URL", which has no scheme.

It must start with https:// — for example https://silicon-api.onrender.com
A bare hostname, a Render resource id (exs-...) or a Key Value URL
(redis://red-...) is not the API origin, and without a scheme the browser
treats it as a relative path and sends requests to this site instead.

MSG
    exit 1
    ;;
esac

echo "==> Building PWA against $API_BASE_URL"

flutter build web \
  --release \
  --pwa-strategy=offline-first \
  --dart-define=API_BASE_URL="$API_BASE_URL"
