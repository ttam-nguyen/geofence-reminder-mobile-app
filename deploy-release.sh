#!/usr/bin/env bash
set -euo pipefail

# Dispatcher. The real work lives in the two per-platform scripts so each one can print its own help
# and be run directly:
#
#   ./deploy-android.sh [--diagnostics] [--device SERIAL]
#   ./deploy-ios.sh     [--device UDID]
#
# This entry point exists so the older command keeps working:
#
#   ./deploy-release.sh            -> deploy-android.sh
#   ./deploy-release.sh --ios      -> deploy-ios.sh

ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT"

usage() {
  cat <<'EOF'
Usage: ./deploy-release.sh [--ios] [other options]

  (no flag)   Android: build a release APK and install it (deploy-android.sh)
  --ios       iPhone: build Release, install, launch (deploy-ios.sh)
  --help      this message

Everything after the mode flag is passed through, so --diagnostics and --device work as they do in
the underlying scripts. Run ./deploy-android.sh --help or ./deploy-ios.sh --help for the details.
EOF
}

# Only a bare --help is ours; --ios --help belongs to deploy-ios.sh.
if [ "${1:-}" = "-h" ] || [ "${1:-}" = "--help" ]; then
  usage
  exit 0
fi

if [ "${1:-}" = "--ios" ]; then
  shift
  exec "$ROOT/deploy-ios.sh" "$@"
fi

exec "$ROOT/deploy-android.sh" "$@"
