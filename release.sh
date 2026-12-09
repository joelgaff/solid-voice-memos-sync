#!/usr/bin/env bash
# Publishes manifest.json's version the way Obsidian's directory reads it: a
# GitHub release whose tag is exactly the version, with main.js,
# manifest.json and styles.css attached. No GitHub Actions: it runs here, after every check.
#   ./release.sh            check, tag, push and publish
#   ./release.sh --dry-run  only the checks
set -euo pipefail
cd "$(dirname "$0")"
fail() { echo "release: $*" >&2; exit 1; }

version=$(node -p 'require("./manifest.json").version')
[[ $version =~ ^[0-9]+\.[0-9]+\.[0-9]+$ ]] || fail "manifest version $version isn't x.y.z"
[[ $(node -p 'require("./package.json").version') == "$version" ]] || fail "package.json's version isn't $version"
node -e 'process.exit(require("./versions.json")[process.argv[1]] === require("./manifest.json").minAppVersion ? 0 : 1)' "$version" \
  || fail "versions.json doesn't map $version to the manifest's minAppVersion"
[[ -z $(git status --porcelain) ]] || fail "commit your changes first"
git rev-parse -q --verify "refs/tags/$version" >/dev/null && fail "$version is already tagged"

npm test --silent
npm run lint --silent
npm run e2e --silent
e2e/clean-build.sh

[[ ${1:-} == --dry-run ]] && { echo "release: $version passes every check (dry run, nothing published)"; exit 0; }
npm run build --silent
git tag "$version"
git push origin HEAD "$version"
gh release create "$version" main.js manifest.json styles.css --title "$version" --generate-notes
