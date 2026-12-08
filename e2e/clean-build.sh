#!/usr/bin/env bash
# Builds the committed tree in a fresh clone, as the community directory's build check does.
set -euo pipefail
repo="$(cd "$(dirname "$0")/.." && pwd)"
tmp="$(mktemp -d)"; trap 'rm -rf "$tmp"' EXIT
git clone -q "$repo" "$tmp/repo"
cd "$tmp/repo" && npm ci --silent && npm run build --silent && test -s main.js && echo "clean build ok"
