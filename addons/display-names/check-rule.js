#!/usr/bin/env node
// Runs display-names.js against the public node list and shows what the rule would
// name every AT-LV8-... node if the fixed table MAP did not exist, next to the fixed
// name. Also lists AT-LV8-... nodes that are not in MAP (they get their name from the rule).
// No browser needed. Exit code 1 if a MAP entry gets no rule result (no neighbours).
// Usage: node addons/display-names/check-rule.js [base-url]
const fs = require('fs');
const path = require('path');
const base = process.argv[2] || 'https://map.carinthiamesh.com';
const src = fs.readFileSync(path.join(__dirname, 'display-names.js'), 'utf8')
  .replace('var MAP = {', 'var MAP = {}; var MAPX = {')
  .replace('var DYN = {};', 'var DYN = {}; globalThis.__DYN = DYN; globalThis.__MAP = MAPX;');
(async () => {
  const realFetch = fetch;
  const data = await (await realFetch(base + '/api/nodes?limit=5000')).json();
  globalThis.window = {};
  globalThis.Response = function () {};
  Response.prototype.json = () => Promise.resolve(JSON.parse(JSON.stringify(data)));
  (0, eval)(src);
  const r = new Response(); r.url = '/api/nodes?limit=5000';
  await Response.prototype.json.call(r);
  let missing = 0, differ = 0;
  for (const [k, v] of Object.entries(__MAP)) {
    const rule = __DYN[k];
    if (!rule) missing++;
    else if (rule !== v) differ++;
    console.log((rule === v ? 'same    ' : rule ? 'differs ' : 'no rule ') + k.padEnd(28) + ' fixed=' + v.padEnd(26) + ' rule=' + (rule || '-'));
  }
  const others = Object.keys(__DYN).filter((k) => !__MAP[k]);
  console.log('\nfixed entries: ' + Object.keys(__MAP).length + ', rule differs: ' + differ + ', no rule: ' + missing);
  console.log('AT-LV8 nodes outside MAP (named by the rule): ' + (others.length ? others.map((k) => k + ' -> ' + __DYN[k]).join('; ') : 'none'));
  process.exit(missing ? 1 : 0);
})();
