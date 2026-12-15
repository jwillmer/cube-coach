#!/usr/bin/env bash
# (Re)start the Cube Coach server (page from dist/ + relay + MCP) in the background.
# For a Linux machine you keep it running on; build first (npm run build). PORT defaults to 8133;
# log and pid file go to the project folder.
set -euo pipefail
cd "$(dirname "$0")/.."
PORT="${PORT:-8133}"
LOG="cube-coach.log"
PIDFILE="cube-coach.pid"

if [[ -f "$PIDFILE" ]] && kill -0 "$(cat "$PIDFILE")" 2>/dev/null; then
  # The pid is the process group leader (setsid): stop the whole group (npm → tsx → node).
  kill -- "-$(cat "$PIDFILE")" 2>/dev/null || true
fi
# Anything still holding the port (e.g. started before this script existed).
for pid in $(ss -ltnp "sport = :$PORT" 2>/dev/null | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u); do
  kill "$pid" 2>/dev/null || true
done
for _ in $(seq 1 20); do
  ss -ltn "sport = :$PORT" | grep -q LISTEN || break
  sleep 0.25
done

PORT="$PORT" STATIC_DIR=dist setsid nohup npx tsx src/server/index.ts >"$LOG" 2>&1 </dev/null &
echo $! >"$PIDFILE"
for _ in $(seq 1 40); do
  if curl -fs "http://127.0.0.1:$PORT/healthz" >/dev/null; then
    echo "cube-coach server up on :$PORT (pid $(cat "$PIDFILE"))"
    exit 0
  fi
  sleep 0.25
done
echo "server did not come up — see $LOG" >&2
tail -20 "$LOG" >&2
exit 1
