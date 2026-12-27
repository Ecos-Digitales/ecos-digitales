#!/bin/sh
# Synthetic only: this never uses --remote or a real D1 ID.
set -eu
cd "$(dirname "$0")/../.."
state=$(mktemp -d -t ecos-d1-test)
trap 'rm -rf -- "$state"' EXIT HUP INT TERM
WRANGLER_SEND_METRICS=false ./node_modules/.bin/wrangler d1 execute DB --local --config migration/d1-prototype/wrangler.local.toml --persist-to "$state" --file migration/d1-prototype/content.sql
TEST_D1_DIR="$state" node migration/d1-prototype/test_d1_local.mjs
