import http from 'node:http'; import fs from 'node:fs'; import { spawn } from 'node:child_process';
import puppeteer from 'puppeteer-core';
const [browserName, RUNS = '5'] = process.argv.slice(2);
const WAIT = +(process.env.WAIT || 1000);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const got = new Map();
function collect(delay) {
  return (req, res) => {
    const u = new URL(req.url, 'http://x');
    const cors = { 'access-control-allow-origin': req.headers.origin || '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'POST', 'access-control-allow-credentials': 'true', 'access-control-max-age': u.pathname === '/warm/v1/traces' ? '600' : '0' };
    if (req.method === 'OPTIONS') return setTimeout(() => { res.writeHead(204, cors); res.end(); }, delay);
    if (req.method === 'POST') {
      const chunks = []; req.on('data', c => chunks.push(c));
      req.on('end', () => {
        try { const n = JSON.parse(Buffer.concat(chunks)).resourceSpans.flatMap(r => r.scopeSpans).flatMap(s => s.spans).length; const id = u.searchParams.get('run'); got.set(id, (got.get(id) || 0) + n); } catch {}
        setTimeout(() => { res.writeHead(200, { ...cors, 'content-type': 'application/json' }); res.end('{}'); }, delay);
      });
      return;
    }
    const v = u.searchParams.get('v');
    if (u.pathname === '/bundle') { res.writeHead(200, { 'content-type': 'text/javascript' }); return res.end(fs.readFileSync(v + '.js')); }
    res.writeHead(200, { 'content-type': 'text/html', 'cache-control': 'no-store' });
    res.end(u.pathname === '/p' ? `<script src="/bundle?v=${v}"></script>` : '<p>next</p>');
  };
}
const A = http.createServer(collect(0)).listen(8101, '127.0.0.1'); const B = http.createServer(collect(200)).listen(8102, '127.0.0.1');
await sleep(200);
const base = `http://127.0.0.1:${A.address().port}`;
const C = http.createServer(collect(200)).listen(8103, '127.0.0.1'); const D = http.createServer(collect(0)).listen(8104, '127.0.0.1'); await sleep(200);
const port = s => `http://127.0.0.1:${s.address().port}`;
// Page is served by A (no delay). "same-200ms" serves page and collector from C.
const nets = {
  'same-0ms': { page: base, url: `${base}/v1/traces` },
  'same-200ms': { page: port(C), url: `${port(C)}/v1/traces` },
  'cross-0ms': { page: base, url: `${port(D)}/v1/traces` },
  'cross-200ms': { page: base, url: `${port(B)}/v1/traces` },
  'cross-200ms-preflight-cached': { page: base, url: `${port(B)}/warm/v1/traces`, warm: true },
};
let driver;
if (browserName === 'webkit') {
  const proc = spawn('WebKitWebDriver', ['--port=4555', '--host=127.0.0.1'], { stdio: 'ignore' }); await sleep(800);
  const call = async (method, path, body) => { const r = await fetch('http://127.0.0.1:4555' + path, { method, body: body && JSON.stringify(body) }); const j = await r.json(); if (j.value?.error) throw new Error(j.value.message); return j.value; };
  const { sessionId, capabilities } = await call('POST', '/session', { capabilities: { alwaysMatch: {} } });
  const s = `/session/${sessionId}`;
  const exec = script => call('POST', s + '/execute/sync', { script, args: [] });
  const home = await call('GET', s + '/window');
  driver = { version: capabilities.browserVersion,
    async open(url) { const { handle } = await call('POST', s + '/window/new', { type: 'window' }); await call('POST', s + '/window', { handle }); await call('POST', s + '/url', { url }); return {
      eval: js => exec(js), close: async () => { await call('DELETE', s + '/window'); await call('POST', s + '/window', { handle: home }); } }; },
    async quit() { await call('DELETE', s).catch(() => {}); proc.kill(); } };
} else {
  const b = await puppeteer.launch(browserName === 'firefox'
    ? { browser: 'firefox', executablePath: process.env.FIREFOX || '../ff/firefox/firefox', headless: true }
    : { executablePath: process.env.CHROMIUM || '/opt/pw-browsers/chromium', headless: true, args: ['--no-sandbox'] });
  driver = { version: await b.version(),
    async open(url) { const p = await b.newPage(); await p.goto(url); return { eval: js => p.evaluate(`(()=>{${js}})()`), close: () => p.close({ runBeforeUnload: true }) }; },
    quit: () => b.close() };
}
const expected = { small: 20, medium: 100, large: 512, oversizedFirst: 21 };
console.log('engine', browserName, driver.version);
let id = 0;
expected.kb07 = expected.kb1 = 512;
for (const payload of process.env.PAYLOAD ? [process.env.PAYLOAD] : ['small', 'medium', 'large', 'oversizedFirst']) for (const mode of ['visible', 'navigate', 'close']) for (const [net, cfg] of Object.entries(nets)) {
  if (mode === 'visible' && !['same-0ms', 'cross-200ms'].includes(net)) continue;
  if (process.env.SLOW && (!['medium', 'large'].includes(payload) || !['same-0ms', 'cross-200ms', 'cross-200ms-preflight-cached'].includes(net))) continue;
  const row = [];
  for (const v of ['before', 'after']) {
    const counts = [];
    for (let i = 0; i < +RUNS; i++) {
      const run = `${++id}`;
      const tab = await driver.open(`${cfg.page}/p?v=${v}`);
      if (cfg.warm) { // one real export while visible, so the preflight answer is cached
        await tab.eval(`window.setup(${JSON.stringify({ url: cfg.url + '?run=w' + run, payload: 'small' })}); window.flush(); return 1`);
        await sleep(700);
        if (got.get('w' + run) !== 20) throw new Error('warm-up export failed');
      }
      await tab.eval(`window.setup(${JSON.stringify({ url: cfg.url + '?run=' + run, payload })}); return 1`);
      const vis = await tab.eval('return document.visibilityState'); if (vis !== 'visible') throw new Error('page not visible before trigger: ' + vis);
      if (mode === 'visible') { await tab.eval('window.flush(); return 1'); await sleep(WAIT); await tab.close(); }
      else if (mode === 'navigate') { await tab.eval(`location.href='/next'; return 1`); await sleep(WAIT); await tab.close(); }
      else { await tab.close(); await sleep(WAIT); }
      counts.push(got.get(run) || 0);
    }
    const total = counts.reduce((a, b) => a + b, 0);
    row.push(`${v} ${(100 * total / (expected[payload] * +RUNS)).toFixed(0)}% [${counts.join(',')}]`);
  }
  console.log([browserName, payload, mode, net, ...row].join(' | '));
}
await driver.quit(); A.close(); B.close(); process.exit(0);
