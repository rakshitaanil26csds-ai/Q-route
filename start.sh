#!/usr/bin/env bash
# Launch FastAPI backend (:8000) and Vite frontend (:5173) together. Ctrl+C stops both.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# ---- backend setup (first run only)
if [ ! -x "$ROOT/backend/.venv/bin/python" ]; then
  echo "▶ Creating Python venv…"
  python3 -m venv "$ROOT/backend/.venv"
  "$ROOT/backend/.venv/bin/pip" install -q --upgrade pip
  "$ROOT/backend/.venv/bin/pip" install -q -r "$ROOT/backend/requirements.txt"
fi

# ---- frontend setup (first run only)
if [ ! -d "$ROOT/frontend/node_modules" ]; then
  echo "▶ Installing frontend packages…"
  (cd "$ROOT/frontend" && npm install)
fi

pids=()
cleanup() {
  echo; echo "▶ Shutting down…"
  for pid in ${pids[@]+"${pids[@]}"}; do kill "$pid" 2>/dev/null || true; done
  wait 2>/dev/null || true
}
trap cleanup EXIT INT TERM

echo "▶ Backend  → http://localhost:8000  (docs: /docs)"
(cd "$ROOT/backend" && exec .venv/bin/uvicorn main:app --host 0.0.0.0 --port 8000) &
pids+=($!)

echo "▶ Frontend → http://localhost:5173"
(cd "$ROOT/frontend" && exec npm run dev -- --port 5173 --strictPort) &
pids+=($!)

wait -n 2>/dev/null || wait
