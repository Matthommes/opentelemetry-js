# Page-unload delivery harness

For [open-telemetry/opentelemetry-js#7232](https://github.com/open-telemetry/opentelemetry-js/pull/7232).

It counts the spans that reach a local collector when a page with queued spans is flushed, navigates away, or closes.

## Run

Needs Node, a checkout of opentelemetry-js after `npm ci`, and the browsers you want to test.

```sh
npm i puppeteer-core esbuild
export OTEL=~/opentelemetry-js CHROMIUM=/path/to/chrome FIREFOX=/path/to/firefox
sh build.sh origin/main before
sh build.sh <pr-branch> after
node run.mjs chromium 5
node run.mjs firefox 5
xvfb-run -a node run.mjs webkit 5   # needs WebKitWebDriver

# throttled upload, Linux and root only, affects ports 8101-8104
sh shape.sh && SLOW=1 WAIT=5000 node run.mjs chromium 3
tc qdisc del dev lo root
```

`before` is one build and `after` the other. `PAYLOAD=kb1` sends 512 spans of about 1 KB.

## The same-origin navigate difference

On `main` at `a1964c4`, Chromium 159 delivered 512 of 512 spans to a same-origin collector on navigation, with 700 B and 1 KB spans, unthrottled and at 2 Mbit/s. Navigation is `location.href = '/next'` on the same server, and `/next` responds at once. Chromium 161 has not been tried.
