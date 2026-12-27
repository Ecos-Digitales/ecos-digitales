#!/bin/sh
# Synthetic data only. Binds to loopback and deletes state on exit.
set -eu
cd "$(dirname "$0")/../.."
state=$(mktemp -d -t ecos-http-test)
pid=
cleanup() { if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || :; wait "$pid" 2>/dev/null || :; fi; rm -rf -- "$state"; }
trap cleanup EXIT
trap 'exit 130' HUP INT TERM
wrangler=./node_modules/.bin/wrangler
config=migration/d1-prototype/wrangler.local.toml
export WRANGLER_SEND_METRICS=false
"$wrangler" d1 execute DB --local --config "$config" --persist-to "$state" --file migration/d1-prototype/content.sql
"$wrangler" d1 execute DB --local --config "$config" --persist-to "$state" --file migration/d1-prototype/fixture-http.sql
"$wrangler" dev --local --config "$config" --persist-to "$state" --ip 127.0.0.1 --port 18787 --inspector-port 0 >"$state/dev.log" 2>&1 &
pid=$!
i=0
until grep -q 'Ready on http://127.0.0.1:18787' "$state/dev.log"; do
  if ! kill -0 "$pid" 2>/dev/null || [ "$i" -ge 30 ]; then cat "$state/dev.log"; exit 1; fi
  i=$((i + 1)); sleep 1
done
node migration/d1-prototype/test-worker-http.mjs
