#!/usr/bin/env bash
#
# Vercel install step for the Flutter PWA.
#
# Vercel's build image has no Flutter SDK, so fetch one. Lives in a script
# rather than inline in vercel.json because Vercel caps installCommand and
# buildCommand at 256 characters.
#
# Runs with the working directory set to the project's Root Directory (app/).

set -euo pipefail

FLUTTER_DIR="${FLUTTER_DIR:-$HOME/flutter}"
FLUTTER_CHANNEL="${FLUTTER_CHANNEL:-stable}"

if [ ! -x "$FLUTTER_DIR/bin/flutter" ]; then
  echo "==> Cloning Flutter ($FLUTTER_CHANNEL) into $FLUTTER_DIR"
  git clone --depth 1 -b "$FLUTTER_CHANNEL" \
    https://github.com/flutter/flutter.git "$FLUTTER_DIR"
else
  echo "==> Reusing cached Flutter SDK at $FLUTTER_DIR"
fi

# The SDK is a git checkout Flutter inspects at runtime; without this, git's
# ownership check can reject it inside a build container.
git config --global --add safe.directory "$FLUTTER_DIR" || true

export PATH="$FLUTTER_DIR/bin:$PATH"

# First run downloads the Dart SDK and web engine artifacts. Restricting to web
# skips the Android/iOS toolchains, which this build never needs.
flutter config --no-analytics >/dev/null 2>&1 || true
flutter precache --web

flutter --version
flutter pub get
