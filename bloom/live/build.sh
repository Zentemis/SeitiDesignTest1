#!/bin/sh
# Joins the current (flow.json) and the engine's parts into water.js. Run this after every change in src/.
set -e
cd "$(dirname "$0")"
{ printf 'window.FLOW='; cat flow.json; printf ';\n'; cat src/1-water.js src/2-show.js src/3-bubble.js src/4-gl.js src/5-size.js src/6-run.js; } > water.js
node --check water.js
wc -c water.js
