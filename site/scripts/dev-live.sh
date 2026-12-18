#!/bin/sh
# Local only. Never print an access token or write one to the Site source.
set -eu
cd "$(dirname "$0")/.."
test -n "${GOOGLE_CLOUD_PROJECT:-}" || { echo 'Set GOOGLE_CLOUD_PROJECT for the intended Vertex AI project.'; exit 1; }
if test -f .dev.vars; then echo 'Move .dev.vars aside before starting live mode.'; exit 1; fi
umask 077
export PLANNER_TOKEN="$(openssl rand -hex 32)"
printf "PLANNER_URL=http://127.0.0.1:8100\nPLANNER_TOKEN=%s\n" "$PLANNER_TOKEN" > .dev.vars
cleanup() {
  rm -f .dev.vars
  if [ -n "${PLANNER_PID:-}" ]; then kill "$PLANNER_PID" 2>/dev/null || true; fi
}
trap cleanup EXIT INT TERM
(cd ../planner && export BARAATOS_VERTEX=1 AWS_EC2_METADATA_DISABLED=true && exec uv run uvicorn app:app --host 127.0.0.1 --port 8100 --no-access-log) &
PLANNER_PID=$!
unset PLANNER_TOKEN
npm run dev -- --port 5249 --hostname 127.0.0.1
