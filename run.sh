#!/bin/sh
# Lance FitTrack et ouvre le navigateur. Usage : ./run.sh [port]
cd "$(dirname "$0")" || exit 1
PORT="${1:-8765}"
(sleep 1; xdg-open "http://localhost:$PORT" >/dev/null 2>&1) &
exec python3 app.py --port "$PORT"
