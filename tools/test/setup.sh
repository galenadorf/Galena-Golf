#!/bin/bash
# setup.sh: the node packages, Chromium, and the three libraries Chromium lacks on WSL (no sudo: unpacked into .libs). Run once.
set -e
T="$(cd "$(dirname "$0")" && pwd)"
cd "$T"
npm install --no-audit --no-fund
npx playwright install chromium
mkdir -p .libs/debs
cd .libs/debs
apt-get download libnss3 libnspr4 libasound2t64
for d in *.deb; do dpkg-deb -x "$d" ..; done
echo "ready: libraries in $T/.libs/usr/lib/x86_64-linux-gnu"
