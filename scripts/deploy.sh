#!/usr/bin/env bash
# Build and publish dist/ to the gh-pages branch (served by GitHub Pages).
# shortcut: manual deploy because the gh token lacks the `workflow` scope; switch to a GitHub Actions deploy once it has it.
set -euo pipefail
cd "$(dirname "$0")/.."
npm test
npm run build
cd dist
touch .nojekyll # serve files as-is
git init -q
git checkout -q -b gh-pages
git add -A
git commit -q -m "Deploy $(git -C .. rev-parse --short HEAD)"
git -c credential.helper= -c credential.helper='!gh auth git-credential' push -q -f https://github.com/Rokerpro/SHIK.git gh-pages
rm -rf .git
echo "Deployed: https://rokerpro.github.io/SHIK/"
