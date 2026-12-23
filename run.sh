#!/bin/sh
# Lance FitTrack et ouvre le navigateur. Usage : ./run.sh [port]
cd "$(dirname "$0")" || exit 1
PORT="${1:-8765}"
(sleep 1; xdg-open "http://localhost:$PORT" >/dev/null 2>&1) &
# proxy/VPN pour le coach IA : une adresse dans proxy.local (ignoré par git), ex : http://127.0.0.1:12450
[ -z "$FITTRACK_PROXY" ] && [ -f proxy.local ] && FITTRACK_PROXY="$(head -n1 proxy.local | tr -d '[:space:]')" && export FITTRACK_PROXY
exec python3 app.py --port "$PORT"
