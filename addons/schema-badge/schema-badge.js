/* CarinthiaMesh add-on, not part of CoreScope. Marks fixed nodes (repeater,
   room) whose name does not follow AT-<Bezirkskennzeichen>-<Name>:
   - every fixed node located in Carinthia (polygon POLY) whose name does not
     start with AT-<Austrian plate code>; names with another country prefix
     (SI-, IT-, ...) are left alone
   - plus, anywhere, names starting with AT-<one of OFF>
   Shown as a badge in the nodes list, map popups and the live node panel, a
   dashed outline with a small warning sign on map and live markers, a note in
   the live tooltip and one line in the live legend.
   Remove: see custom/README.txt */
(function () {
  var OFF = ['LV8', 'KTN'];
  var CODES = ' A AM B BA BB BD BG BH BK BL BM BN BP BR BZ DL DO DZ E EF EU FB FE FF FK FR FV FW G GB GD GF GK GM GR GS GU HA HB HE HF HL HO I IL IM JE JO JU JW K KB KD KF KG KI KK KL KO KR KS KU L LA LB LE LF LI LL LN LZ MA MD ME MI MT MU MZ N ND NK O OP OW P PE PL RA RE RI RO S SB SD SE SK SL SO SP SR SV SW SZ T TA TD TU UU V VB VD VI VK VL VO W WB WD WE WK WL WN WO WT WU WY WZ ZE ZT ZW ';
  /* rough outline of Carinthia, [lon, lat] */
  var POLY = [[12.72,47.10],[13.0,47.05],[13.25,47.10],[13.45,47.13],[13.62,47.07],[13.78,47.0],[13.88,46.93],[14.1,46.93],[14.35,47.03],[14.55,47.01],[14.75,47.06],[14.98,46.99],[15.02,46.8],[15.08,46.65],[14.95,46.6],[14.8,46.5],[14.57,46.37],[14.43,46.43],[14.26,46.43],[14.0,46.48],[13.71,46.51],[13.5,46.55],[13.28,46.55],[12.94,46.6],[12.72,46.64],[12.72,46.72],[12.9,46.77],[12.84,46.9],[12.74,47.0]];
  var LABEL = '\u26a0\ufe0e Nicht im Bezirksschema: bitte Namen anpassen'; /* popup, panel, tooltip */
  var SHORT = '\u26a0\ufe0e Name anpassen'; /* nodes list */
  var LEGEND = 'Gestrichelt \u2014 Name nicht im Bezirksschema';
  var TIP = 'Ortsfeste Knoten hei\u00dfen AT-<Bezirkskennzeichen>-<Name>, zum Beispiel AT-SP-Goldeck. Bitte den Namen an das Schema anpassen. Klick f\u00fcr die Anleitung im Wiki.';
  var URL = 'https://wiki.carinthiamesh.com/repeater-setup';
  var re = new RegExp('^\\W*AT-(' + OFF.join('|') + ')(?![A-Za-z0-9])', 'i');
  var bad = null; /* names of off-scheme fixed nodes in Carinthia, filled from /api/nodes */
  var pending = [];

  function inside(lon, lat) {
    var r = false, j = POLY.length - 1;
    for (var i = 0; i < POLY.length; i++) {
      var xi = POLY[i][0], yi = POLY[i][1], xj = POLY[j][0], yj = POLY[j][1];
      if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) r = !r;
      j = i;
    }
    return r;
  }
  function nameOk(nm) {
    var m = /^\W*AT-([A-Za-z]{1,2})(?![A-Za-z0-9])/i.exec(nm);
    return !!m && CODES.indexOf(' ' + m[1].toUpperCase() + ' ') >= 0;
  }
  function foreign(nm) {
    var m = /^\W*([A-Za-z]{2})-/.exec(nm);
    return !!m && m[1].toUpperCase() !== 'AT';
  }
  function isOff(nm) {
    nm = String(nm || '').trim();
    return re.test(nm) || (bad !== null && bad[nm] === true);
  }
  function dec(s) { var e = document.createElement('textarea'); e.innerHTML = s; return e.value; }
  function link(text) {
    var a = document.createElement('a');
    a.className = 'cm-schema-badge';
    a.textContent = text || LABEL;
    a.title = TIP;
    a.href = URL;
    a.target = '_blank';
    a.rel = 'noopener';
    return a;
  }

  var st = document.createElement('style');
  /* amber on dark, darker orange on light; same theme switch as CoreScope */
  st.textContent = ':root{--cm-off:#b45309;--cm-off-bg:rgba(180,83,9,.10);--cm-off-halo:#fff}' +
    '[data-theme="dark"]{--cm-off:#f5c542;--cm-off-bg:rgba(245,197,66,.12);--cm-off-halo:#000}' +
    '@media (prefers-color-scheme: dark){:root:not([data-theme="light"]){--cm-off:#f5c542;--cm-off-bg:rgba(245,197,66,.12);--cm-off-halo:#000}}' +
    '.cm-schema-note{color:var(--cm-off)}' +
    '.cm-schema-badge,.leaflet-popup-content a.cm-schema-badge{display:inline-block;margin-left:6px;padding:1px 7px;border-radius:10px;font-size:11px;font-weight:600;line-height:16px;color:var(--cm-off) !important;border:1px solid var(--cm-off);background:var(--cm-off-bg);white-space:nowrap;text-decoration:none}' +
    '.leaflet-popup-content a.cm-schema-badge{margin:0 0 6px 0}' +
    '.cm-off-schema{outline:2px dashed var(--cm-off);outline-offset:2px;border-radius:6px}' +
    '.live-node-marker.cm-off-schema{border-radius:50%}' +
    /* small warning sign at the marker's top right corner */
    '.cm-off-schema::after{content:"\\26A0\\FE0E";position:absolute;top:-11px;right:-10px;font-size:11px;line-height:1;font-weight:700;color:var(--cm-off);text-shadow:0 0 2px var(--cm-off-halo),0 0 2px var(--cm-off-halo);pointer-events:none}';
  document.head.appendChild(st);

  /* nodes list */
  function mark() {
    var rows = document.querySelectorAll('table.data-table tbody tr');
    for (var i = 0; i < rows.length; i++) {
      var tr = rows[i];
      if (tr.getAttribute('data-cm-schema')) continue;
      tr.setAttribute('data-cm-schema', '1');
      var s = tr.querySelector('td strong');
      if (!s || !isOff(s.textContent)) continue;
      if (!/repeater|room/i.test(tr.textContent)) continue;
      var a = link(SHORT);
      a.addEventListener('click', function (e) { e.stopPropagation(); });
      s.parentNode.insertBefore(a, s.nextSibling);
    }
  }
  /* live view: node panel */
  function markPanel() {
    var c = document.getElementById('nodeDetailContent');
    var h = c && c.querySelector('h3');
    if (!h || h.getAttribute('data-cm-schema')) return;
    h.setAttribute('data-cm-schema', '1');
    if (!isOff(h.textContent) || !/repeater|room/i.test(c.textContent)) return;
    h.parentNode.appendChild(link());
  }
  /* live view: one line in the legend */
  function markLegend() {
    var r = document.getElementById('roleLegendList');
    var p = r && r.parentNode;
    if (!p || p.querySelector('.cm-legend')) return;
    var uls = p.querySelectorAll('ul.legend-list');
    if (!uls.length) return;
    var li = document.createElement('li');
    li.className = 'cm-legend';
    var s = document.createElement('span');
    s.className = 'cm-schema-note';
    s.textContent = '\u26a0\ufe0e ';
    li.appendChild(s);
    li.appendChild(document.createTextNode(LEGEND));
    uls[uls.length - 1].appendChild(li);
  }
  var t = null;
  new MutationObserver(function () {
    if (t) return;
    t = setTimeout(function () { t = null; try { mark(); } catch (e) {} try { markPanel(); } catch (e) {} try { markLegend(); } catch (e) {} }, 250);
  }).observe(document.documentElement, { childList: true, subtree: true });
  try { mark(); } catch (e) {}

  /* map and live view markers */
  var badge = '<a class="cm-schema-badge" href="' + URL + '" target="_blank" rel="noopener" title="' + TIP.replace(/</g, '&lt;').replace(/>/g, '&gt;') + '">' + LABEL + '</a><br>';
  var note = ' <span class="cm-schema-note">\u00b7 ' + LABEL + '</span>';
  function tag(m) { if (m.__cmOff && m._icon && m._icon.classList) m._icon.classList.add('cm-off-schema'); }
  function popupHead(c) {
    if (typeof c !== 'string' || c.indexOf('map-popup') < 0 || !/REPEATER|ROOM/i.test(c)) return null;
    return c.match(/<h3[^>]*>([^<]*)<\/h3>/);
  }
  function liveTip(m, c, o) {
    var ic = m.options && m.options.icon && m.options.icon.options;
    return typeof c === 'string' && o && o.className === 'live-tooltip' && ic && /live-node-(repeater|room)/.test(ic.className || '');
  }
  try {
    if (window.L && L.Marker && L.Marker.prototype.bindPopup) {
      var P = L.Marker.prototype;
      var bind = P.bindPopup;
      P.bindPopup = function (c, o) {
        try {
          var h = popupHead(c);
          if (h) {
            if (isOff(dec(h[1]))) {
              c = c.replace(h[0], h[0] + badge);
              this.__cmOff = true;
              tag(this);
            } else if (bad === null) pending.push({ m: this, k: 'p', c: c, h: h });
          }
        } catch (e) {}
        return bind.call(this, c, o);
      };
      var tip = P.bindTooltip;
      if (typeof tip === 'function') {
        P.bindTooltip = function (c, o) {
          try {
            if (liveTip(this, c, o)) {
              if (isOff(dec(c))) {
                c = c + note;
                this.__cmOff = true;
                tag(this);
              } else if (bad === null) pending.push({ m: this, k: 't', c: c });
            }
          } catch (e) {}
          return tip.call(this, c, o);
        };
      }
      if (typeof P._initIcon === 'function') {
        var init = P._initIcon;
        P._initIcon = function () {
          var r = init.apply(this, arguments);
          try { tag(this); } catch (e) {}
          return r;
        };
      }
    }
  } catch (e) {}

  /* which nodes stand in Carinthia: one request for the node list */
  function loaded(list) {
    var b = {};
    for (var i = 0; i < list.length; i++) {
      var n = list[i];
      if (!n || (n.role !== 'repeater' && n.role !== 'room')) continue;
      var nm = String(n.name || '').trim();
      if (!nm || !n.lat || !n.lon || !inside(n.lon, n.lat)) continue;
      if (foreign(nm) || nameOk(nm)) continue;
      b[nm] = true;
    }
    bad = b;
    var p = pending; pending = [];
    for (var k = 0; k < p.length; k++) {
      try {
        var x = p[k];
        if (x.k === 'p') {
          if (!isOff(dec(x.h[1]))) continue;
          x.m.__cmOff = true; tag(x.m);
          if (x.m.setPopupContent) x.m.setPopupContent(x.c.replace(x.h[0], x.h[0] + badge));
        } else {
          if (!isOff(dec(x.c))) continue;
          x.m.__cmOff = true; tag(x.m);
          if (x.m.setTooltipContent) x.m.setTooltipContent(x.c + note);
        }
      } catch (e) {}
    }
    try {
      var rows = document.querySelectorAll('[data-cm-schema]');
      for (var r = 0; r < rows.length; r++) {
        var el = rows[r];
        var has = el.tagName === 'TR' ? el.querySelector('.cm-schema-badge') : el.parentNode.querySelector('.cm-schema-badge');
        if (!has) el.removeAttribute('data-cm-schema');
      }
      mark(); markPanel();
    } catch (e) {}
  }
  try {
    fetch('/api/nodes?limit=5000').then(function (r) { return r.json(); }).then(function (d) {
      loaded((d && d.nodes) || (Array.isArray(d) ? d : []));
    }).catch(function () { bad = {}; pending = []; });
  } catch (e) { bad = {}; pending = []; }
})();
