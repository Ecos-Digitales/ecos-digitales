#!/bin/sh
# Synthetic data only, loopback only. Ctrl-C cleans temporary state.
set -eu
cd "$(dirname "$0")/../.."
state=$(mktemp -d -t ecos-ui-test)
worker= vite=
cleanup() {
  for pid in "$vite" "$worker"; do
    if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || :; wait "$pid" 2>/dev/null || :; fi
  done
  rm -rf -- "$state"
}
trap cleanup EXIT
trap 'exit 130' HUP INT TERM
for port in 18787 18888; do
  if lsof -nP -iTCP:"$port" -sTCP:LISTEN >/dev/null 2>&1; then echo "Puerto ocupado: $port"; exit 1; fi
done
wrangler=./node_modules/.bin/wrangler
config=migration/d1-prototype/wrangler.local.toml
export WRANGLER_SEND_METRICS=false
"$wrangler" d1 execute DB --local --config "$config" --persist-to "$state" --file migration/d1-prototype/content.sql
"$wrangler" d1 execute DB --local --config "$config" --persist-to "$state" --file migration/d1-prototype/fixture-http.sql
"$wrangler" d1 execute DB --local --config "$config" --persist-to "$state" --file migration/d1-prototype/fixture-ui.sql
"$wrangler" dev --local --config "$config" --persist-to "$state" --ip 127.0.0.1 --port 18787 --inspector-port 0 >"$state/worker.log" 2>&1 &
worker=$!
i=0
until grep -q 'Ready on http://127.0.0.1:18787' "$state/worker.log"; do
  if ! kill -0 "$worker" 2>/dev/null || [ "$i" -ge 30 ]; then cat "$state/worker.log"; exit 1; fi
  i=$((i + 1)); sleep 1
done
VITE_D1_LOCAL=1 VITE_SUPABASE_URL=http://127.0.0.1:1 VITE_SUPABASE_ANON_KEY=fake ./node_modules/.bin/vite --host 127.0.0.1 --port 18888 --strictPort >"$state/vite.log" 2>&1 &
vite=$!
i=0
until grep -q 'http://127.0.0.1:18888/' "$state/vite.log"; do
  if ! kill -0 "$vite" 2>/dev/null || [ "$i" -ge 30 ]; then cat "$state/vite.log"; exit 1; fi
  i=$((i + 1)); sleep 1
done
echo 'Vista sintética: http://127.0.0.1:18888/noticias/publico  (Ctrl-C para cerrar)'
wait "$vite"
