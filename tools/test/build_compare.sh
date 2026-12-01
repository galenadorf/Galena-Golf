#!/bin/bash
# build_compare.sh [--ref REF] all | key ...: tools/course/build.py as it is now against the one at git REF (default HEAD). Each course is
# copied (course.py, out/, .cache/) with every tools/course/*.py into a scratch folder, built with REF's build.py, its out/ put back as it
# was, built with the current one, and every file in out/ and the build log compared byte for byte. The real out/ and .cache/ are only
# read. Also reports a build that writes into .cache/. Exits 1 if any course differs.
set -u
REF=HEAD
if [ "${1:-}" = "--ref" ]; then REF=$2; shift 2; fi
T="$(cd "$(dirname "$0")" && pwd)"; R="$(cd "$T/../.." && pwd)"; TC="$R/tools/course"
PY="${GALENA_PY:-$HOME/.venvs/galena/bin/python}"
W="${TMPDIR:-/tmp}/galena_build_compare"; mkdir -p "$W"
git -C "$R" show "$REF:tools/course/build.py" > "$W/build_ref.py" || exit 2
if [ "${1:-}" = "all" ] || [ $# -eq 0 ]; then set -- $(ls "$TC/courses"); fi
md5s() { (cd "$1" && find . -type f -exec md5sum {} + | sort); }
fail=0
for K in "$@"; do
  SB="$W/$K"; rm -rf "$SB"; mkdir -p "$SB/tc/courses/$K"
  cp "$TC"/*.py "$SB/tc/"; cp -r "$TC/courses/$K/." "$SB/tc/courses/$K/"; rm -rf "$SB/tc/courses/$K/__pycache__"
  cd "$SB/tc"; cp -r "courses/$K/out" "$SB/out0"; md5s "courses/$K/.cache" > "$SB/cache0"
  cp "$W/build_ref.py" build.py; "$PY" build.py --course "$K" > "$SB/logA" 2>&1; ea=$?
  md5s "courses/$K/out" > "$SB/outA"; rm -rf "courses/$K/out"; cp -r "$SB/out0" "courses/$K/out"
  cp "$TC/build.py" build.py; "$PY" build.py --course "$K" > "$SB/logB" 2>&1; eb=$?
  md5s "courses/$K/out" > "$SB/outB"; md5s "courses/$K/.cache" > "$SB/cache1"
  # (a failing build's traceback names build.py's own line numbers, which a refactor moves: compare the logs without them)
  sed -E 's/line [0-9]+/line N/' "$SB/logA" > "$SB/logA_"; sed -E 's/line [0-9]+/line N/' "$SB/logB" > "$SB/logB_"
  note=""; cmp -s "$SB/cache0" "$SB/cache1" || note=" (the build wrote into .cache/)"
  if [ $ea -eq $eb ] && cmp -s "$SB/outA" "$SB/outB" && cmp -s "$SB/logA_" "$SB/logB_"; then
    echo "$K: identical ($(wc -l < "$SB/outA") files, exit $ea)$note"
  else
    echo "$K: DIFFERENT (exit $ea vs $eb)$note"; diff "$SB/outA" "$SB/outB" | head -6; diff "$SB/logA_" "$SB/logB_" | head -6; fail=1
  fi
  cd "$W"; rm -rf "$SB"
done
exit $fail
