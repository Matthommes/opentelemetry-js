#!/bin/sh
# usage: OTEL=/path/to/opentelemetry-js ./build.sh <git-ref> <before|after>
set -e
H=$(cd "$(dirname "$0")" && pwd)
cd "$OTEL" && git checkout -q "$1"
NX_DAEMON=false npx nx run-many -t compile -p @opentelemetry/exporter-trace-otlp-http @opentelemetry/sdk-trace
cp "$H/entry.js" .h-entry.js
NODE_PATH="$H/node_modules" node -e "require('esbuild').build({entryPoints:['.h-entry.js'],bundle:true,platform:'browser',format:'iife',outfile:'$H/$2.js',nodePaths:['node_modules']})"
rm .h-entry.js
