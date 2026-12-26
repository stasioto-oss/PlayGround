#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
rm -rf dist
mkdir -p dist
cp src/index.html src/style.css src/game.js dist/
# Keep asset URLs root-relative for static serving.
