#!/usr/bin/env node
// Runs the rule from custom/schema-badge.js against the public node list and
// prints which fixed nodes it marks. No browser needed.
// Usage: node tools/check-rule.js [base-url] [expected-count]
const fs = require('fs');
const path = require('path');
const base = process.argv[2] || 'https://map.carinthiamesh.com';
const expected = process.argv[3] ? Number(process.argv[3]) : null;
const src = fs.readFileSync(path.join(__dirname, '..', 'custom', 'schema-badge.js'), 'utf8')
  .replace('bad = b;', 'bad = b; globalThis.__isOff = isOff;');
const el = () => ({ style: {}, appendChild() {}, setAttribute() {}, addEventListener() {}, set innerHTML(v) { this.value = v; } });
global.document = { createElement: el, head: { appendChild() {} }, querySelectorAll: () => [], getElementById: () => null, documentElement: {} };
global.MutationObserver = class { observe() {} };
global.window = {};
(async () => {
  const realFetch = fetch;
  const d = await (await realFetch(base + '/api/nodes?limit=5000')).json();
  global.fetch = () => Promise.resolve({ json: () => Promise.resolve(d) });
  (0, eval)(src);
  await new Promise((r) => setTimeout(r, 50));
  const marked = d.nodes.filter((n) => (n.role === 'repeater' || n.role === 'room') && globalThis.__isOff(n.name)).map((n) => n.name).sort();
  console.log(marked.length + ' marked');
  for (const m of marked) console.log('  ' + m);
  const page = await (await realFetch(base + '/')).text();
  const tag = page.includes('schema-badge.js');
  console.log('script tag in page: ' + (tag ? 'yes' : 'NO'));
  if (!tag || (expected !== null && marked.length !== expected)) process.exit(1);
})().catch((e) => { console.error(e); process.exit(1); });
