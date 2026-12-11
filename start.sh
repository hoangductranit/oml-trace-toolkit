#!/usr/bin/env bash
# Starts the OML Trace Hub on this machine. Nothing leaves the laptop and no AI
# tokens are spent: the hub reads the local SQLite cache under .oml-hub/.
set -euo pipefail

cd "$(dirname "$0")"

if [ ! -d node_modules ]; then
  echo "Installing dependencies (first run only)..."
  npm install
fi

if [ ! -f .oml-hub/trace-hub.db ]; then
  echo "No local cache found. Seeding the demo portfolio so the hub opens with data..."
  npm run seed
fi

PORT="${PORT:-4398}"
echo
echo "OML Trace Hub: http://127.0.0.1:${PORT}"
echo "Press Ctrl+C to stop."
echo
exec npx next dev -H 127.0.0.1 -p "${PORT}"
