#!/bin/bash
# build.sh: makes vendor/three.r187.min.js from entry.js (three 0.187.0, bundled with esbuild, in a temporary folder)
set -e
H="$(cd "$(dirname "$0")" && pwd)"; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
cp "$H/entry.js" "$T/"; cd "$T"; npm init -y >/dev/null; npm i --silent three@0.187.0 esbuild@0.25
npx esbuild entry.js --bundle --minify --format=iife --legal-comments=inline --outfile="$H/../../vendor/three.r187.min.js"
