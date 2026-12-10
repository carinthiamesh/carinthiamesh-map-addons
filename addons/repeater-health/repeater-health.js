/* CarinthiaMesh add-on, not part of CoreScope. Shows repeater health from the
   repeater health service (carinthiamesh-repeater-check), reached under BASE on the
   same domain through CoreScope's Caddy (see custom/Caddyfile):
   - battery voltage and MCU temperature as a badge in the nodes list, map popups and
     the live node panel, with uptime, age and runtime estimate in its tooltip
   - a solid ring on map and live markers when the battery is low (amber) or
     critical (red), one line in the live legend
   Values older than STALE_H hours are shown greyed out and give no ring.
   Remove: see README "Undo". */
(function () {
  var BASE = '/health';
  var STALE_H = 48;
  var health = null; /* name -> summary entry, filled from BASE/api/summary */
  var pending = [];

  function fmt(v, d) {
    return v === null || v === undefined ? '–' : Number(v).toLocaleString('de-AT', { minimumFractionDigits: d, maximumFractionDigits: d });
  }
  function ageH(n) { return (Date.now() - Date.parse(n.at)) / 3600000; }
  function stale(n) { return ageH(n) > STALE_H; }
  function ago(n) {
    var h = ageH(n);
    if (h < 1) return 'vor ' + Math.max(1, Math.round(h * 60)) + ' min';
    return h < 48 ? 'vor ' + Math.round(h) + ' h' : 'vor ' + Math.round(h / 24) + ' Tagen';
  }
  function uptime(s) {
    if (s === null || s === undefined) return '–';
    var d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600);
    return d ? d + ' d ' + h + ' h' : h + ' h';
  }
  function estimate(e) {
    if (!e) return 'keine';
    if (e.days === 0) return 'unter der Abschaltschwelle';
    if (e.days) return 'ca. ' + fmt(e.days, 0) + ' Tage bis zur Abschaltung';
    if (e.reason === 'stable') return 'Spannung stabil';
    return 'noch zu wenig Daten';
  }
  function levelOf(n) { return stale(n) ? 'stale' : n.level || 'ok'; }
  function short(n) {
    var s = '⚡︎ ' + fmt(n.voltage, 2) + ' V';
    if (n.temperature !== null && n.temperature !== undefined) s += ' · ' + fmt(n.temperature, 0) + ' °C';
    return s;
  }
  function tip(n) {
    return 'Spannung ' + fmt(n.voltage, 2) + ' V' +
      (n.level === 'low' ? ' (niedrig)' : n.level === 'critical' ? ' (kritisch)' : '') +
      ', Temperatur (Prozessor) ' + (n.temperature === null ? '–' : fmt(n.temperature, 1) + ' °C') +
      ', läuft seit ' + uptime(n.uptimeSecs) + (n.restarted ? ' (neu gestartet)' : '') +
      '. Geprüft ' + ago(n) + (stale(n) ? ' – veraltet' : '') +
      '. Schätzung: ' + estimate(n.estimate) + '. Klick für den Verlauf.';
  }
  function get(nm) {
    if (!health) return null;
    return health[String(nm || '').trim()] || null;
  }
  function dec(s) { var e = document.createElement('textarea'); e.innerHTML = s; return e.value; }
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function href(n) { return BASE + '/status.html?node=' + n.pubkey; }
  function badgeEl(n) {
    var a = document.createElement('a');
    a.className = 'cm-health cm-health-' + levelOf(n);
    a.textContent = short(n);
    a.title = tip(n);
    a.href = href(n);
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }
  function badgeHtml(n) {
    return '<a class="cm-health cm-health-' + levelOf(n) + '" href="' + href(n) + '" target="_blank" rel="noopener" title="' +
      esc(tip(n)) + '">' + esc(short(n)) + '</a><br>';
  }

  var st = document.createElement('style');
  st.textContent = ':root{--cm-h-ok:#1f8a52;--cm-h-low:#b45309;--cm-h-crit:#c0392b;--cm-h-stale:#8a948f}' +
    '[data-theme="dark"]{--cm-h-ok:#3fb97a;--cm-h-low:#f5c542;--cm-h-crit:#ef6b5b}' +
    '@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--cm-h-ok:#3fb97a;--cm-h-low:#f5c542;--cm-h-crit:#ef6b5b}}' +
    '.cm-health,.leaflet-popup-content a.cm-health{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:10px;font-size:11px;font-weight:600;line-height:16px;white-space:nowrap;text-decoration:none;border:1px solid currentColor}' +
    '.leaflet-popup-content a.cm-health{margin:0 0 6px 0}' +
    'td.cm-h-cell{white-space:normal}td.cm-h-cell a.cm-health{margin:2px 0 0 0}' +
    '.cm-health-ok{color:var(--cm-h-ok) !important}.cm-health-low{color:var(--cm-h-low) !important}' +
    '.cm-health-critical{color:var(--cm-h-crit) !important}.cm-health-stale{color:var(--cm-h-stale) !important;font-weight:400}' +
    /* solid ring; the naming-scheme mark uses outline, so both can show at once */
    '.cm-h-ring-low{box-shadow:0 0 0 3px var(--cm-h-low);border-radius:50%}' +
    '.cm-h-ring-critical{box-shadow:0 0 0 3px var(--cm-h-crit);border-radius:50%}' +
    '.cm-h-legend-low{color:var(--cm-h-low)}.cm-h-legend-crit{color:var(--cm-h-crit)}';
  document.head.appendChild(st);

  /* nodes list */
  function mark() {
    var rows = document.querySelectorAll('table.data-table tbody tr');
    for (var i = 0; i < rows.length; i++) {
      var tr = rows[i];
      if (tr.getAttribute('data-cm-health')) continue;
      var s = tr.querySelector('td strong');
      if (!s) continue;
      tr.setAttribute('data-cm-health', '1');
      var n = get(s.textContent);
      if (!n || !/repeater|room/i.test(tr.textContent)) continue;
      var a = badgeEl(n);
      a.addEventListener('click', function (e) { e.stopPropagation(); });
      /* own line: the name cell is nowrap with overflow hidden, a badge beside the
         name would be cut off on narrow screens */
      var td = s.closest ? s.closest('td') : null;
      if (td) td.classList.add('cm-h-cell');
      var after = s.parentNode.querySelector('.cm-schema-badge') || s;
      after.parentNode.insertBefore(a, after.nextSibling);
      after.parentNode.insertBefore(document.createElement('br'), a);
    }
  }
  /* live view: node panel */
  function markPanel() {
    var c = document.getElementById('nodeDetailContent');
    var h = c && c.querySelector('h3');
    if (!h || h.getAttribute('data-cm-health')) return;
    h.setAttribute('data-cm-health', '1');
    var n = get(h.textContent);
    if (!n || !/repeater|room/i.test(c.textContent)) return;
    var b = badgeEl(n);
    b.style.marginLeft = '0';
    var line = document.createElement('div');
    line.className = 'cm-health-line';
    line.appendChild(b);
    h.parentNode.insertBefore(line, h.nextSibling);
  }
  /* live view: legend */
  function markLegend() {
    var r = document.getElementById('roleLegendList');
    var p = r && r.parentNode;
    if (!p || p.querySelector('.cm-h-legend')) return;
    var uls = p.querySelectorAll('ul.legend-list');
    if (!uls.length) return;
    var li = document.createElement('li');
    li.className = 'cm-h-legend';
    li.innerHTML = '<span class="cm-h-legend-low">◯</span> <span class="cm-h-legend-crit">◯</span> Ring — Akku niedrig / kritisch';
    uls[uls.length - 1].appendChild(li);
  }
  var t = null;
  new MutationObserver(function () {
    if (t) return;
    t = setTimeout(function () { t = null; try { mark(); } catch (e) {} try { markPanel(); } catch (e) {} try { markLegend(); } catch (e) {} }, 250);
  }).observe(document.documentElement, { childList: true, subtree: true });

  /* map and live markers */
  function ring(m) {
    if (!m.__cmHealth || !m._icon || !m._icon.classList) return;
    var lv = levelOf(m.__cmHealth);
    m._icon.classList.toggle('cm-h-ring-low', lv === 'low');
    m._icon.classList.toggle('cm-h-ring-critical', lv === 'critical');
  }
  function popupHead(c) {
    if (typeof c !== 'string' || c.indexOf('map-popup') < 0 || !/REPEATER|ROOM/i.test(c)) return null;
    return c.match(/<h3[^>]*>([^<]*)<\/h3>/);
  }
  function liveTip(m, c, o) {
    var ic = m.options && m.options.icon && m.options.icon.options;
    return typeof c === 'string' && o && o.className === 'live-tooltip' && ic && /live-node-(repeater|room)/.test(ic.className || '');
  }
  function applyPopup(m, c, h) {
    var n = get(dec(h[1]));
    if (!n) return c;
    m.__cmHealth = n;
    ring(m);
    /* after the naming-scheme badge if it is there, so both stay on top */
    var at = c.indexOf('cm-schema-badge') >= 0 ? c.indexOf('<br>', c.indexOf('cm-schema-badge')) + 4 : c.indexOf(h[0]) + h[0].length;
    return c.slice(0, at) + badgeHtml(n) + c.slice(at);
  }
  function applyTip(m, c) {
    var n = get(dec(c.replace(/ <span[\s\S]*$/, '')));
    if (!n) return c;
    m.__cmHealth = n;
    ring(m);
    return c + ' <span class="cm-health-' + levelOf(n) + '">· ' + esc(short(n)) + '</span>';
  }
  try {
    if (window.L && L.Marker && L.Marker.prototype.bindPopup) {
      var P = L.Marker.prototype;
      var bind = P.bindPopup;
      P.bindPopup = function (c, o) {
        try {
          var h = popupHead(c);
          if (h) {
            if (health) c = applyPopup(this, c, h);
            else pending.push({ m: this, k: 'p', c: c, h: h });
          }
        } catch (e) {}
        return bind.call(this, c, o);
      };
      var tipFn = P.bindTooltip;
      if (typeof tipFn === 'function') {
        P.bindTooltip = function (c, o) {
          try {
            if (liveTip(this, c, o)) {
              if (health) c = applyTip(this, c);
              else pending.push({ m: this, k: 't', c: c });
            }
          } catch (e) {}
          return tipFn.call(this, c, o);
        };
      }
      if (typeof P._initIcon === 'function') {
        var init = P._initIcon;
        P._initIcon = function () {
          var r = init.apply(this, arguments);
          try { ring(this); } catch (e) {}
          return r;
        };
      }
    }
  } catch (e) {}

  function loaded(nodes) {
    var h = {}, dup = {};
    for (var i = 0; i < nodes.length; i++) {
      var n = nodes[i];
      var nm = String(n.name || '').trim();
      if (!nm || n.voltage === null || n.voltage === undefined) continue;
      if (h[nm]) dup[nm] = true; /* two repeaters with one name: show neither */
      h[nm] = n;
    }
    for (var d in dup) delete h[d];
    health = h;
    var p = pending; pending = [];
    for (var k = 0; k < p.length; k++) {
      try {
        var x = p[k];
        if (x.k === 'p') {
          var c = applyPopup(x.m, x.c, x.h);
          if (c !== x.c && x.m.setPopupContent) x.m.setPopupContent(c);
        } else {
          var tc = applyTip(x.m, x.c);
          if (tc !== x.c && x.m.setTooltipContent) x.m.setTooltipContent(tc);
        }
      } catch (e) {}
    }
    try {
      var marked = document.querySelectorAll('[data-cm-health]');
      for (var r = 0; r < marked.length; r++) marked[r].removeAttribute('data-cm-health');
      mark(); markPanel();
    } catch (e) {}
  }
  try {
    fetch(BASE + '/api/summary').then(function (r) { return r.json(); }).then(function (d) {
      loaded((d && d.nodes) || []);
    }).catch(function () { health = {}; pending = []; });
  } catch (e) { health = {}; pending = []; }
})();
