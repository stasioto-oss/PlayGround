#!/usr/bin/env bash
set -euo pipefail

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$PROJECT_DIR"
PORT="${PORT:-3000}"
export PORT

RUNNER_TEMP="${RUNNER_TEMP:-/home/runner/work/_temp}"
WEB_DIR="$RUNNER_TEMP/omgithub-web"
mkdir -p "$WEB_DIR"

run_timed() {
  local label="$1"
  shift
  echo "[$label] starting"
  /usr/bin/time -p "$@"
  echo "[$label] complete"
}

run_timed build bash ./build.sh

mkdir -p dist
cat > "$WEB_DIR/deployment-output.json" <<JSON
{"project":"$PROJECT_DIR","directory":"$PROJECT_DIR/dist"}
JSON

echo "[serve] http://127.0.0.1:${PORT}"
run_timed serve python3 -m http.server "$PORT" --bind 127.0.0.1 --directory dist