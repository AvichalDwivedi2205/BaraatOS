#!/bin/zsh
# Launch the isolated Studio rehearsal from Finder or Terminal.
set -eu
cd "$(dirname "$0")/site"
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin:$HOME/.local/bin"
url='http://127.0.0.1:5249/organizer?screen=weddings&wedding=all'
studio_is_running() {
  curl -s --max-time 2 'http://127.0.0.1:5249/api/host?portfolio=1' | grep -q 'Sign in to open your weddings'
}
if studio_is_running; then
  open "$url"
  exit 0
fi
if [[ ! -d node_modules ]]; then npm run install:ci; fi
if [[ ! -f dist/server/wrangler.json ]]; then npm run build; fi
args=()
if [[ -x ../planner/.venv/bin/python ]] && command -v gcloud >/dev/null && [[ -n "$(gcloud config get-value project 2>/dev/null)" ]]; then
  args+=(--vertex)
fi
(
 for count in {1..45}; do
   if studio_is_running; then
     open "$url"
     exit 0
   fi
   sleep 1
 done
) &
echo 'Keep this window open during the rehearsal. Press Control-C to stop.'
exec node scripts/studio-local.mjs "${args[@]}"
