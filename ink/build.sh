#!/bin/sh
# Joins the engine's parts into water.js. Run this after every change in src/.
set -e
cd "$(dirname "$0")"
cat src/1-water.js src/2-traces.js src/3-courses.js src/4-land.js src/5-scene.js src/6-bubble.js src/7-gl.js src/8-size.js src/9-ink.js src/10-run.js src/11-bench.js > water.js
node --check water.js
wc -c water.js
