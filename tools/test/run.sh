#!/bin/bash
# run.sh <test.js> [args]: serve the repo on localhost:8765 and run a browser test with the libraries Chromium needs (setup.sh); exits
# with the test's own status
T="$(cd "$(dirname "$0")" && pwd)"
R="$(cd "$T/../.." && pwd)"
# a server left by a run that was cut short: only a process that is exactly that command (pkill -f would also match any shell whose
# command line merely mentions it)
for pid in $(pgrep -x python3); do
  [ "$(tr '\0' ' ' < "/proc/$pid/cmdline" 2>/dev/null)" = "python3 -m http.server 8765 " ] && kill "$pid"
done
sleep .3
cd "$R" || exit 2
python3 -m http.server 8765 >/dev/null 2>&1 &
SRV=$!
trap 'kill $SRV 2>/dev/null' INT TERM
sleep 1
LD_LIBRARY_PATH="$T/.libs/usr/lib/x86_64-linux-gnu${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}" node "$T/$1" "${@:2}"
st=$?
kill $SRV 2>/dev/null
wait $SRV 2>/dev/null
exit $st
