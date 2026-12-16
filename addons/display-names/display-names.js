/* CarinthiaMesh add-on, not part of CoreScope. Display names only: nodes named
   AT-LV8-... are shown under a name in the district scheme, AT-<Bezirkskennzeichen>-<Name>.
   The devices keep advertising their own name; this script rewrites the node data the page
   receives (fetch responses and WebSocket messages) before CoreScope draws it.
   - MAP: fixed names, checked by hand, they win over the rule.
   - everything else named AT-LV8-...: the district is the majority of the three nearest
     nodes that already follow the scheme (at most 30 km away), the place is taken from the
     device name (ADL<number>- dropped, spaces become hyphens). Nodes without position are
     left alone.
   In the node detail response the name carries the original: "<new> (Original: <old>, ...)".
   The same code sits in addons/3d-map/bridge.js (addons/display-names/sync-bridge.sh).
   Check: node addons/display-names/check-rule.js [base-url] */
(function () {
  if (window.__lv8Rename) return; window.__lv8Rename = true;
  var MAP = {
    'AT-LV8-ADL805-Gailtal 1': 'AT-HE-Gailtal-1',
    'AT-LV8-ADL805-Gailtal 2': 'AT-HE-Gailtal-2',
    'AT-LV8-ADL808 Drautal 2': 'AT-SP-Drautal-2',
    'AT-LV8-ADL808-Drautal 1': 'AT-SP-Drautal-1',
    'AT-LV8-ADL808-Drautal 3': 'AT-SP-Drautal-3',
    'AT-LV8-ADL811-Viktring': 'AT-KL-Viktring',
    'AT-LV8-ADL864-Spittal 1': 'AT-SP-Spittal-1',
    'AT-LV8-ADL864-Spittal R': 'AT-SP-Spittal-R',
    'AT-LV8-Falkert': 'AT-FE-Falkert',
    'AT-LV8-GerlitzenGipfel': 'AT-VL-Gerlitzen-Gipfel',
    'AT-LV8-Goldeck-Gipfel': 'AT-SP-Goldeck',
    'AT-LV8-Magdalensberg': 'AT-KL-Magdalensberg',
    'AT-LV8-Petzen': 'AT-VK-Petzen',
    'AT-LV8-Pyramidenkogel': 'AT-KL-Pyramidenkogel',
    'AT-LV8-ST-Veit 1': 'AT-SV-St-Veit-1'
  };
  var DYN = {};
  var CODES = ' K KL VI VL FE HE SV SP VK WO ';
  var LV8 = /^\W*AT-LV8-/i, SCHEMA = /^\W*AT-([A-Za-z]{1,2})-/;
  function num(x) { x = Number(x); return isFinite(x) ? x : null; }
  function learn(list) {
    var ref = [], todo = [], i, n, m, la, lo;
    for (i = 0; i < list.length; i++) {
      n = list[i];
      if (!n || typeof n.name !== 'string') continue;
      la = num(n.lat); lo = num(n.lon);
      if (la === null || lo === null || (la === 0 && lo === 0)) continue;
      m = SCHEMA.exec(n.name);
      if (m && CODES.indexOf(' ' + m[1].toUpperCase() + ' ') >= 0 && !LV8.test(n.name)) ref.push({ c: m[1].toUpperCase(), la: la, lo: lo });
      else if (LV8.test(n.name) && (n.role === 'repeater' || n.role === 'room') && !MAP[n.name.trim()]) todo.push({ nm: n.name.trim(), la: la, lo: lo });
    }
    todo.forEach(function (t) {
      if (DYN[t.nm]) return;
      var k = Math.cos(t.la * Math.PI / 180);
      var near = ref.map(function (r) { var dx = (r.lo - t.lo) * k, dy = r.la - t.la; return { c: r.c, d: dx * dx + dy * dy }; })
        .sort(function (a, b) { return a.d - b.d; }).slice(0, 3);
      if (!near.length || Math.sqrt(near[0].d) * 111 > 30) return;
      var cnt = {}, best = near[0].c;
      near.forEach(function (x) { cnt[x.c] = (cnt[x.c] || 0) + 1; });
      Object.keys(cnt).forEach(function (c) { if (cnt[c] > cnt[best]) best = c; });
      var ort = t.nm.replace(/^\W*AT-LV8-/i, '').replace(/^ADL\d+[\s-]*/i, '').trim().replace(/\s+/g, '-');
      if (!ort) return;
      DYN[t.nm] = 'AT-' + best + '-' + ort;
    });
  }
  function conv(s, detail) {
    var t = s.trim(), n = MAP[t];
    if (n) return detail ? n + ' (Original: ' + t + ', entspricht nicht der Namensgebung)' : n;
    n = DYN[t];
    if (n) return detail ? n + ' (Original: ' + t + ', entspricht nicht der Namensgebung; Bezirk aus der Lage abgeleitet)' : n;
    return s;
  }
  function walk(o, detail) {
    if (!o || typeof o !== 'object') return;
    var k, v;
    if (Array.isArray(o)) {
      for (k = 0; k < o.length; k++) { v = o[k]; if (typeof v === 'string') o[k] = conv(v, detail); else walk(v, detail); }
      return;
    }
    for (k in o) { v = o[k]; if (typeof v === 'string') o[k] = conv(v, detail); else walk(v, detail); }
  }
  function run(d, detail) {
    var list = Array.isArray(d) ? d : (d && Array.isArray(d.nodes) ? d.nodes : null);
    if (list && list.length > 1) learn(list);
    walk(d, detail);
  }
  var oj = Response.prototype.json;
  Response.prototype.json = function () {
    var u = this.url || '';
    return oj.call(this).then(function (d) {
      try { run(d, /\/api\/nodes\/[0-9a-f]{16,}/i.test(u)); } catch (e) {}
      return d;
    });
  };
  var op = JSON.parse;
  JSON.parse = function (t) {
    var d = op.apply(this, arguments);
    try { if (typeof t === 'string' && /AT-LV8/i.test(t)) walk(d, false); } catch (e) {}
    return d;
  };
})();
