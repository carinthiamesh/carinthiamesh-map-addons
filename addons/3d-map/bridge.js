/*
 * CoreScope 3D Terrain Bridge (CarinthiaMesh Game-Map Edition)
 * Based on dabeani/corescope-3d-map (MIT License).
 * Features:
 *  - Procedural 3D WebGL Radio Towers (Health-colored beacons) & 3D Node Pins
 *  - True airborne 3D Reach Links (cyan bidir / amber unidir) & 3D LOS Laser Beam
 *  - Mini LOS Elevation Profile + 1st Fresnel Zone (869.618 MHz) SVG
 *  - Playable 3D Paper-Plane ("Paket-Flug") with chase-cam, banking, trail & HUD
 *  - WASD Drone Controls, 360° Auto-Orbit on Jump-To, Carinthia Summit Tour
 *  - Lighting Moods (Tag / Sunset / Neon), Basemaps (Dark / Topo / Satellit), 1.0x default terrain
 *  - Live Health integration (/api/health/repeaters) & Mobile-first responsive UX
 */
// >>> display-names (copy of addons/display-names/display-names.js, run sync-bridge.sh) >>>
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
// <<< display-names <<<
(function () {
  'use strict';

  var BRIDGE_VERSION = '2026-12-16.29';
  var PRELOAD_KEY = 'cs3d_carinthia_cached_v1';
  var TERRAIN_TILES = '/addons/3d/terrain/{z}/{x}/{y}.png';
  var NODE_LIMIT = 2000;
  var REFRESH_MS = 45000;
  var ARC_FRAME_MS = 16;
  var ORBIT_DEG_PER_SEC = 7.5;
  var PREFS_KEY = 'cs3d_prefs_v4';
  var EARTH_R = 6371000;
  var FREQ_LAMBDA = 299792458 / 869618000; // ~0.3447 m (EU 869.618 MHz)

  function isMobileViewport() {
    return window.innerWidth <= 680;
  }

  function detectDefaultQuality() {
    if (isMobileViewport()) return 'medium';
    var isTouchMobile = /Android|iPhone|iPad|iPod|Mobile|Tablet/i.test(navigator.userAgent || '');
    if (!isTouchMobile) return 'high';
    var cores = Number(navigator.hardwareConcurrency || 8);
    var mem = Number(navigator.deviceMemory || 8);
    return (cores > 0 && cores <= 6) || (mem > 0 && mem <= 4) ? 'medium' : 'high';
  }

  function currentQuality() {
    var q = state && state.prefs && state.prefs.quality;
    if (q === 'high' || q === 'medium' || q === 'ultra') return q;
    return detectDefaultQuality();
  }

  function isLowPowerDevice() {
    return currentQuality() !== 'high';
  }

  function targetPixelRatio() {
    var q = currentQuality();
    if (q === 'ultra') return 0.65;
    if (q === 'medium') return 1.0;
    return Math.min(window.devicePixelRatio || 1, 1.5);
  }

  function targetDemMaxZoom() {
    var q = currentQuality();
    if (q === 'ultra') return 11;
    if (q === 'medium') return 12;
    return 14;
  }

  var MOODS = {
    day: {
      sky: '#38bdf8', horizon: '#bae6fd', fog: '#e0f2fe',
      skyBlend: 0.4, fogBlend: 0.3, groundBlend: 0.2, hillshade: 0.22
    },
    sunset: {
      sky: '#1e1b4b', horizon: '#f97316', fog: '#4c1d95',
      skyBlend: 0.55, fogBlend: 0.5, groundBlend: 0.35, hillshade: 0.42
    },
    neon: {
      sky: '#0c0720', horizon: '#2b1e5a', fog: '#140d30',
      skyBlend: 0.45, fogBlend: 0.5, groundBlend: 0.35, hillshade: 0.48
    }
  };

  function buildRasterStyle(sourceId, tiles, maxzoom, attribution, exaggeration) {
    var sources = {};
    sources['cs3d-terrain'] = {
      type: 'raster-dem',
      tiles: [TERRAIN_TILES],
      tileSize: 256,
      minzoom: 0,
      maxzoom: targetDemMaxZoom(),
      encoding: 'terrarium'
    };
    sources[sourceId] = {
      type: 'raster',
      tiles: tiles,
      tileSize: 256,
      maxzoom: maxzoom,
      attribution: attribution
    };
    return {
      version: 8,
      glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
      sources: sources,
      terrain: { source: 'cs3d-terrain', exaggeration: exaggeration },
      layers: [
        { id: sourceId + '-layer', type: 'raster', source: sourceId }
      ]
    };
  }

  function styleForBasemap(key) {
    var ex = state.prefs ? state.prefs.exaggeration : 1.0;
    if (key === 'topo') {
      return buildRasterStyle(
        'cs3d-topo',
        [
          'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
          'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
          'https://c.tile.opentopomap.org/{z}/{x}/{y}.png'
        ],
        16,
        '© OpenStreetMap, © OpenTopoMap (CC-BY-SA)',
        ex
      );
    }
    if (key === 'satellite') {
      return buildRasterStyle(
        'cs3d-sat',
        ['https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'],
        17,
        '© Esri, Maxar, Earthstar Geographics',
        ex
      );
    }
    return 'https://tiles.openfreemap.org/styles/dark';
  }

  var BASEMAPS = { dark: true, topo: true, satellite: true };

  function loadPrefs() {
    var defaultCollapsed = isMobileViewport();
    try {
      var raw = localStorage.getItem(PREFS_KEY);
      var p = raw && JSON.parse(raw);
      return {
        basemap: (p && BASEMAPS[p.basemap]) ? p.basemap : 'satellite',
        mood: (p && MOODS[p.mood]) ? p.mood : 'neon',
        exaggeration: (p && isFinite(p.exaggeration)) ? Math.min(2.5, Math.max(1.0, Number(p.exaggeration))) : 1.0,
        arcsEnabled: (p && typeof p.arcsEnabled === 'boolean') ? p.arcsEnabled : true,
        labelsEnabled: (p && typeof p.labelsEnabled === 'boolean') ? p.labelsEnabled : true,
        schemaCheck: (p && typeof p.schemaCheck === 'boolean') ? p.schemaCheck : false,
        quality: (p && (p.quality === 'high' || p.quality === 'medium' || p.quality === 'ultra'))
          ? p.quality
          : ((p && typeof p.lowPower === 'boolean') ? (p.lowPower ? 'medium' : 'high') : detectDefaultQuality()),
        roleFilter: (p && typeof p.roleFilter === 'string') ? p.roleFilter : 'all',
        collapsed: (p && typeof p.collapsed === 'boolean') ? p.collapsed : defaultCollapsed
      };
    } catch (_) {
      return {
        basemap: 'satellite',
        mood: 'neon',
        exaggeration: 1.0,
        arcsEnabled: true,
        labelsEnabled: true,
        schemaCheck: false,
        quality: detectDefaultQuality(),
        roleFilter: 'all',
        collapsed: defaultCollapsed
      };
    }
  }

  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs)); } catch (_) {}
  }

  var state = {
    active: false,
    page: null,
    host: null,
    stage: null,
    overlay: null,
    dock: null,
    launchBtn: null,
    flightHud: null,
    flightPad: null,
    tourHud: null,
    demoCard: null,
    demoActive: false,
    demoMode: '1hop',
    demoTimers: [],
    demoBeams: [], // [{ a, b, elevA, elevB, colorRgb, widthMul }]
    loaderEl: null,
    topbarEl: null,
    map: null,
    popup: null,
    nodes: new Map(),
    health: new Map(), // pubkey_lower -> health row
    elevCache: new Map(), // nodeKey -> raw elevation in meters (unexaggerated)
    elevRefreshTimer: null,
    focusedKey: null,
    flyToken: 0,
    isFlying: false,
    glideRaf: null,
    refresh: null,
    wsHandler: null,
    resizeObserver: null,
    routes: [],
    routeSeen: new Map(),
    pulses: [],
    raf: null,
    lastArcFrame: 0,
    gl: null,
    maplibregl: null,
    terrainEnabled: false,
    observeTimer: null,
    losStart: null,
    losResult: null,
    reachData: null,
    returnHash: '#/live',
    orbitActive: false,
    orbitRaf: null,
    orbitLastTs: 0,
    orbitTarget: null, // { lng, lat, alt, radius, height, angle } for true 3D FreeCamera orbit
    tourActive: false,
    tourTimer: null,
    tourIdx: 0,
    tourStops: [],
    tvActive: false,
    tvEl: null,
    tvClockTimer: null,
    tvIdleTimer: null,
    tvPollTimer: null,
    tvSeenHashes: new Set(),
    tvCountedHashes: new Set(),
    tvStageMap: new Map(),
    tvQueue: [],
    tvQueueTimer: null,
    tvSweepRaf: null,
    tvSweepTimer: null,
    tvSweepDir: 1,
    tvRoutesSinceSummit: 0,
    tvNextReadyAt: 0,
    tvSummitMarker: null,
    tvPktTagEl: null,
    tvFeaturedRoute: null,
    tvLastFollowTs: 0,
    tvPktTimes: [],
    tvTickerItems: [],
    tvHideUiTimer: null,
    tvAudio: { mode: 'off', playing: false, volume: 0.35, ctx: null, gain: null, timer: null, el: null, radioUrl: '', embedUrl: '' },
    keys: {},
    wasdRaf: null,
    wasdLastTs: 0,
    flight: null, // { active, lng, lat, alt, heading, speed, pitch, bank, trail: [], raf, lastTs, nearestName, nearestKm }
    worldDirty: true,
    prefs: loadPrefs()
  };

  var FALLBACK_COLORS = {
    ADVERT: '#22c55e', GRP_TXT: '#3b82f6', TXT_MSG: '#f59e0b', ACK: '#6b7280',
    REQ: '#a855f7', RESPONSE: '#06b6d4', TRACE: '#ec4899', PATH: '#14b8a6',
    ANON_REQ: '#f43f5e', GRP_DATA: '#8b5cf6', MULTIPART: '#0d9488',
    CONTROL: '#b45309', RAW_CUSTOM: '#c026d3'
  };

  var ROLE_COLORS = {
    repeater: '#ef4444',
    companion: '#3b82f6',
    room: '#22c55e',
    sensor: '#f59e0b'
  };

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function currentPage() {
    var route = (location.hash || '').replace(/^#\/?/, '').split('?')[0].split('/')[0].toLowerCase();
    return route === 'map' || route === 'live' || route === '3d' || route === 'demo' ? route : null;
  }

  var isolatedDemoPromise = null;
  function loadIsolatedDemo() {
    if (window.CS3D_Demo) return Promise.resolve(window.CS3D_Demo);
    if (isolatedDemoPromise) return isolatedDemoPromise;
    isolatedDemoPromise = new Promise(function (resolve, reject) {
      if (!document.querySelector('link[data-cs3d-demo-css]')) {
        var lnk = document.createElement('link');
        lnk.rel = 'stylesheet';
        lnk.href = '/addons/3d/demo.css';
        lnk.setAttribute('data-cs3d-demo-css', '1');
        document.head.appendChild(lnk);
      }
      var sc = document.createElement('script');
      sc.src = '/addons/3d/demo.js';
      sc.async = true;
      sc.onload = function () {
        if (window.CS3D_Demo) resolve(window.CS3D_Demo);
        else reject(new Error('CS3D_Demo missing'));
      };
      sc.onerror = function () { reject(new Error('Failed to load /addons/3d/demo.js')); };
      document.head.appendChild(sc);
    });
    return isolatedDemoPromise;
  }

  function openIsolatedDemo() {
    if (state.active) {
      stopTour();
      stopOrbit();
      if (state.flight && state.flight.active) stopFlight();
    }
    loadIsolatedDemo().then(function (api) {
      if (currentPage() !== 'demo') return;
      api.open(function () {
        if (currentPage() === 'demo') {
          location.hash = state.returnHash || '#/live';
        }
      });
    }).catch(function (err) {
      console.error('[corescope-3d] demo load failed', err);
    });
  }

  function hostFor(page) {
    if (page === '3d') return document.body;
    return document.getElementById(page === 'live' ? 'liveMap' : 'leaflet-map');
  }

  function open3dRoute() {
    var h = location.hash || '#/live';
    if (h.toLowerCase().indexOf('#/3d') !== 0) state.returnHash = h;
    location.hash = '#/3d';
  }

  function ensureNavbarLink() {
    try {
      // Inject into EVERY CoreScope nav container (desktop navbar + mobile bottom bar / "More" drawer)
      var refs = document.querySelectorAll('a[href="#/live"], a[href="#/map"]');
      var handledContainers = [];
      refs.forEach(function (ref) {
        if (!ref || !ref.parentElement) return;
        if (ref.closest('.cs3d-stage, .cs3d-dock, main, [role="main"]')) return;
        var isLi = ref.parentElement.tagName === 'LI';
        var anchor = isLi ? ref.parentElement : ref;
        var container = anchor.parentElement;
        if (!container || container === document.body) return;
        if (handledContainers.indexOf(container) !== -1) return;
        handledContainers.push(container);
        if (container.querySelector('[data-cs3d-nav="1"]')) return;

        // Prefer placing right after #/live if present in this container
        var liveInSame = container.querySelector('a[href="#/live"]');
        if (liveInSame && liveInSame.parentElement) {
          var liveIsLi = liveInSame.parentElement.tagName === 'LI';
          var liveAnchor = liveIsLi ? liveInSame.parentElement : liveInSame;
          if (liveAnchor.parentElement === container) {
            isLi = liveIsLi;
            anchor = liveAnchor;
          }
        }

        var cloned = anchor.cloneNode(true);
        var link = isLi ? cloned.querySelector('a') : cloned;
        if (!link) return;
        link.setAttribute('href', '#/3d');
        link.setAttribute('data-cs3d-nav', '1');
        link.removeAttribute('aria-current');
        link.classList.remove('active', 'current', 'selected');
        var svg = link.querySelector('svg');
        if (svg) svg.remove();
        link.textContent = '3D';
        link.title = '3D-Geländekarte (Vollbild)';
        anchor.insertAdjacentElement('afterend', cloned);
      });
    } catch (_) {}
  }

  function defaultCarinthiaView() {
    // Always start cleanly over Carinthia (Wörthersee / Gerlitzen / Dobratsch / Koralpe / Petzen)
    return { lat: 46.70, lng: 14.18, zoom: isMobileViewport() ? 9.1 : 9.8 };
  }

  function pickerFor(host) {
    return host && host.querySelector('.leaflet-control-layers-base');
  }

  function addPickerButton(host) {
    var picker = pickerFor(host);
    if (!picker || picker.querySelector('.cs3d-option')) return;
    var button = document.createElement('button');
    button.type = 'button';
    button.className = 'cs3d-option';
    button.textContent = '3D Terrain';
    button.title = '3D-Geländekarte öffnen';
    button.setAttribute('aria-pressed', state.active ? 'true' : 'false');
    button.addEventListener('click', function (event) {
      event.preventDefault();
      event.stopPropagation();
      if (state.active) deactivate();
      else open3dRoute();
    });
    picker.appendChild(button);
    picker.addEventListener('change', function (event) {
      if (state.active && event.target && event.target.matches('input')) deactivate();
    });
  }

  function ensureLaunchButton(page, host) {
    if (!host || !host.parentElement) return;
    var parent = host.parentElement;
    var btn = parent.querySelector('.cs3d-launch-btn');
    if (!btn) {
      if (getComputedStyle(parent).position === 'static') parent.style.position = 'relative';
      btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'cs3d-launch-btn';
      btn.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (state.active) deactivate();
        else open3dRoute();
      });
      parent.appendChild(btn);
    }
    btn.classList.toggle('cs3d-launch-live', page === 'live');
    btn.classList.toggle('active', state.active);
    btn.textContent = state.active ? '2D Karte' : '3D Ansicht';
    btn.title = state.active ? 'Zurück zur 2D-Karte' : '3D-Geländekarte öffnen';
    state.launchBtn = btn;
  }

  function ensurePicker() {
    ensureNavbarLink();
    var page = currentPage();
    if (!page || page === '3d') return;
    var host = hostFor(page);
    if (!host) return;
    addPickerButton(host);
    ensureLaunchButton(page, host);
  }

  function fitOverlay() {
    if (state.map) { try { state.map.resize(); } catch (_) {} }
  }

  // ---- Geometry & Math Helpers -------------------------------------------
  function coordinates(node) {
    var lat = Number(node && node.lat);
    var lon = Number(node && (node.lon != null ? node.lon : node.lng));
    return isFinite(lat) && isFinite(lon) && !(lat === 0 && lon === 0) ? [lon, lat] : null;
  }

  function nodeKey(node) {
    return String(node.public_key || node.pubKey || node.key || node.id || '');
  }

  function hexRgb(hex) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || '').trim());
    return m ? [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255] : [0.9, 0.9, 0.95];
  }

  function rawGroundElevation(lngLat) {
    try {
      if (!state.map) return null;
      var e = state.map.queryTerrainElevation(lngLat, { exaggerated: false });
      return isFinite(e) && e != null ? e : null;
    } catch (_) { return null; }
  }

  function groundElevation(lngLat) {
    var raw = rawGroundElevation(lngLat);
    if (raw != null) return raw;
    try {
      var e = state.map && state.map.queryTerrainElevation(lngLat);
      if (isFinite(e) && e != null) {
        var ex = state.terrainEnabled ? state.prefs.exaggeration : 1.0;
        return ex > 0 ? e / ex : e;
      }
    } catch (_) {}
    return 0;
  }

  function currentEx() {
    return state.terrainEnabled ? state.prefs.exaggeration : 1.0;
  }

  function cachedNodeElev(key, coord) {
    var v = state.elevCache.get(key);
    if (v != null && isFinite(v) && v > 0) return v;
    var raw = rawGroundElevation(coord);
    if (raw != null && raw > 0) {
      state.elevCache.set(key, raw);
      return raw;
    }
    return v != null && isFinite(v) ? v : (raw != null ? raw : 0);
  }

  function markWorldDirty() {
    state.worldDirty = true;
    if (state.map) state.map.triggerRepaint();
  }

  function updateReachElevations() {
    if (!state.reachData || !state.reachData.links3d) return false;
    var changed = false;
    state.reachData.links3d.forEach(function (lk) {
      var eA = rawGroundElevation(lk.a);
      var eB = rawGroundElevation(lk.b);
      if (eA != null && (eA !== 0 || lk.elevA === 0) && Math.abs(eA - lk.elevA) > 2) {
        lk.elevA = eA;
        changed = true;
      }
      if (eB != null && (eB !== 0 || lk.elevB === 0) && Math.abs(eB - lk.elevB) > 2) {
        lk.elevB = eB;
        changed = true;
      }
    });
    return changed;
  }

  // Lightweight elevation cache refresh: ONLY viewport nodes + Reach endpoints, NEVER during fly/orbit!
  function refreshElevCache(force) {
    if (!state.map || !state.active) return;
    if (!force && (state.isFlying || (state.flight && state.flight.active))) return;
    var bounds = state.map.getBounds();
    var pad = 0.2;
    var minLng = bounds.getWest() - pad, maxLng = bounds.getEast() + pad;
    var minLat = bounds.getSouth() - pad, maxLat = bounds.getNorth() + pad;
    var changed = false;
    var checked = 0;

    state.nodes.forEach(function (node, key) {
      var r = String(node.role || '').toLowerCase();
      var isFixed = (r === 'repeater' || r === 'room');
      if (!isFixed && checked >= 260) return;
      var c = coordinates(node);
      if (!c || c[0] < minLng || c[0] > maxLng || c[1] < minLat || c[1] > maxLat) return;
      if (!isFixed) checked++;
      var raw = rawGroundElevation(c);
      if (raw != null && raw > 0) {
        var prev = state.elevCache.get(key);
        if (prev == null || Math.abs(prev - raw) > 2.0) {
          state.elevCache.set(key, raw);
          changed = true;
        }
      }
    });
    if (updateReachElevations()) changed = true;
    if (state.tourActive) updateTourHud();
    if (changed) markWorldDirty();
  }

  function scheduleElevRefresh(delayMs) {
    if (state.elevRefreshTimer) return;
    state.elevRefreshTimer = setTimeout(function () {
      state.elevRefreshTimer = null;
      refreshElevCache(false);
    }, delayMs || 250);
  }

  // ---- Carinthia Client-Side Tile Preloader (Browser Disk Cache) ---------
  function lon2tile(lon, z) { return Math.floor((lon + 180) / 360 * Math.pow(2, z)); }
  function lat2tile(lat, z) {
    var rad = lat * Math.PI / 180;
    return Math.floor((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * Math.pow(2, z));
  }

  function buildCarinthiaTileUrls(basemap) {
    var urls = [];
    // Carinthia bounding box (46.38..47.12 N, 12.85..15.05 E)
    var zooms = [9, 10, 11];
    zooms.forEach(function (z) {
      var xMin = lon2tile(12.85, z), xMax = lon2tile(15.05, z);
      var yMin = lat2tile(47.12, z), yMax = lat2tile(46.38, z);
      for (var x = xMin; x <= xMax; x++) {
        for (var y = yMin; y <= yMax; y++) {
          urls.push({ url: '/addons/3d/terrain/' + z + '/' + x + '/' + y + '.png', cors: true });
          if (basemap === 'satellite') {
            urls.push({ url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/' + z + '/' + y + '/' + x, cors: false });
          } else if (basemap === 'topo') {
            urls.push({ url: 'https://a.tile.opentopomap.org/' + z + '/' + x + '/' + y + '.png', cors: false });
          }
        }
      }
    });
    return urls;
  }

  function prewarmPointTiles(coord, basemap) {
    if (!coord || coord.length < 2) return;
    var z = 12;
    var cx = lon2tile(coord[0], z);
    var cy = lat2tile(coord[1], z);
    for (var dx = -1; dx <= 1; dx++) {
      for (var dy = -1; dy <= 1; dy++) {
        var x = cx + dx, y = cy + dy;
        fetch('/addons/3d/terrain/' + z + '/' + x + '/' + y + '.png', {
          mode: 'same-origin', cache: 'force-cache'
        }).catch(function () {});
        if (basemap === 'satellite') {
          fetch('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/' + z + '/' + y + '/' + x, {
            mode: 'no-cors', cache: 'force-cache'
          }).catch(function () {});
        } else if (basemap === 'topo') {
          fetch('https://a.tile.opentopomap.org/' + z + '/' + x + '/' + y + '.png', {
            mode: 'no-cors', cache: 'force-cache'
          }).catch(function () {});
        }
      }
    }
  }

  function preloadCarinthiaTiles(basemap, onProgress, shouldAbort) {
    var list = buildCarinthiaTileUrls(basemap);
    var total = list.length;
    var done = 0;
    var idx = 0;
    var concurrency = 10;

    return new Promise(function (resolve) {
      if (!total) { resolve(); return; }
      var active = 0;
      function next() {
        if (shouldAbort && shouldAbort()) {
          if (active === 0) resolve();
          return;
        }
        while (active < concurrency && idx < total) {
          var item = list[idx++];
          active++;
          fetch(item.url, {
            mode: item.cors ? 'same-origin' : 'no-cors',
            cache: 'force-cache'
          }).catch(function () {}).finally(function () {
            active--;
            done++;
            if (onProgress) onProgress(done, total);
            if (done >= total || (shouldAbort && shouldAbort())) {
              if (active === 0) resolve();
            } else {
              next();
            }
          });
        }
      }
      next();
    });
  }

  function haversine(a, b) {
    var toRad = Math.PI / 180;
    var dLat = (b[1] - a[1]) * toRad, dLon = (b[0] - a[0]) * toRad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * EARTH_R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function translated(m, o) {
    var r = Array.prototype.slice.call(m);
    for (var i = 0; i < 4; i++) r[12 + i] = m[i] * o[0] + m[4 + i] * o[1] + m[8 + i] * o[2] + m[12 + i];
    return new Float32Array(r);
  }

  function compile(gl, type, source) {
    var shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  function matchesRole(role) {
    var f = state.prefs.roleFilter;
    if (!f || f === 'all') return true;
    var r = String(role || 'unknown').toLowerCase();
    if (f === 'other') return r !== 'repeater' && r !== 'companion';
    return r === f;
  }

  function getHealthFor(pubkey) {
    if (!pubkey) return null;
    return state.health.get(String(pubkey).toLowerCase()) || null;
  }

  // Exact CarinthiaMesh naming schema logic matching addons/schema-badge/schema-badge.js
  var SCHEMA_OFF_RE = /^\W*AT-(LV8|KTN)(?![A-Za-z0-9])/i;
  var SCHEMA_CODES = ' A AM B BA BB BD BG BH BK BL BM BN BP BR BZ DL DO DZ E EF EU FB FE FF FK FR FV FW G GB GD GF GK GM GR GS GU HA HB HE HF HL HO I IL IM JE JO JU JW K KB KD KF KG KI KK KL KO KR KS KU L LA LB LE LF LI LL LN LZ MA MD ME MI MT MU MZ N ND NK O OP OW P PE PL RA RE RI RO S SB SD SE SK SL SO SP SR SV SW SZ T TA TD TU UU V VB VD VI VK VL VO W WB WD WE WK WL WN WO WT WU WY WZ ZE ZT ZW ';
  var CARINTHIA_POLY = [[12.72,47.10],[13.0,47.05],[13.25,47.10],[13.45,47.13],[13.62,47.07],[13.78,47.0],[13.88,46.93],[14.1,46.93],[14.35,47.03],[14.55,47.01],[14.75,47.06],[14.98,46.99],[15.02,46.8],[15.08,46.65],[14.95,46.6],[14.8,46.5],[14.57,46.37],[14.43,46.43],[14.26,46.43],[14.0,46.48],[13.71,46.51],[13.5,46.55],[13.28,46.55],[12.94,46.6],[12.72,46.64],[12.72,46.72],[12.9,46.77],[12.84,46.9],[12.74,47.0]];
  var SCHEMA_WIKI_URL = 'https://wiki.carinthiamesh.com/repeater-setup';

  function inCarinthiaPoly(lon, lat) {
    var r = false, j = CARINTHIA_POLY.length - 1;
    for (var i = 0; i < CARINTHIA_POLY.length; i++) {
      var xi = CARINTHIA_POLY[i][0], yi = CARINTHIA_POLY[i][1], xj = CARINTHIA_POLY[j][0], yj = CARINTHIA_POLY[j][1];
      if ((yi > lat) !== (yj > lat) && lon < (xj - xi) * (lat - yi) / (yj - yi) + xi) r = !r;
      j = i;
    }
    return r;
  }

  function schemaNameOk(nm) {
    var m = /^\W*AT-([A-Za-z]{1,2})(?![A-Za-z0-9])/i.exec(nm);
    return !!m && SCHEMA_CODES.indexOf(' ' + m[1].toUpperCase() + ' ') >= 0;
  }

  function schemaForeign(nm) {
    var m = /^\W*([A-Za-z]{2})-/.exec(nm);
    return !!m && m[1].toUpperCase() !== 'AT';
  }

  /* Naming-scheme marks are off since 2026-12-16: LV8 nodes are shown under display names
     (addons/display-names). Set to true to bring the marks back. */
  var SCHEMA_MARKS_ENABLED = false;

  function isOffSchemaNode(role, name, coord) {
    if (!SCHEMA_MARKS_ENABLED) return false;
    var r = String(role || '').toLowerCase();
    if (r !== 'repeater' && r !== 'room') return false;
    var nm = String(name || '').trim();
    if (!nm) return false;
    if (SCHEMA_OFF_RE.test(nm)) return true;
    if (!coord || coord.length < 2 || !inCarinthiaPoly(coord[0], coord[1])) return false;
    if (schemaForeign(nm) || schemaNameOk(nm)) return false;
    return true;
  }

  function nodeBeaconColor(role, pubkey, name, coord) {
    var r = String(role || '').toLowerCase();
    if ((r === 'repeater' || r === 'room') && state.prefs && state.prefs.schemaCheck) {
      return isOffSchemaNode(r, name, coord) ? '#f5c542' : '#22c55e';
    }
    if (r === 'repeater') {
      var h = getHealthFor(pubkey);
      if (h) {
        if (h.status === 'online' || h.online === 1) return '#22c55e';
        if (h.status === 'uncertain') return '#facc15';
        return '#94a3b8';
      }
      return '#ef4444';
    }
    return ROLE_COLORS[r] || '#a78bfa';
  }

  // ---- 3D World Custom WebGL Layer (3D Towers, Airborne LOS/Reach, Paper Plane)
  var BEACON_VS = [
    'attribute vec3 a_pos; attribute vec4 a_col;',
    'uniform mat4 u_matrix; uniform float u_scale;',
    'varying vec3 v_rgb;',
    'void main() {',
    '  gl_Position = u_matrix * vec4(a_pos, 1.0);',
    '  gl_PointSize = a_col.a * u_scale;',
    '  v_rgb = a_col.rgb;',
    '}'
  ].join('\n');

  var BEACON_FS = [
    'precision mediump float;',
    'varying vec3 v_rgb;',
    'void main() {',
    '  vec2 d = gl_PointCoord - vec2(0.5);',
    '  float dist = length(d) * 2.0;',
    '  if (dist > 1.0) discard;',
    '  float halo = exp(-dist * dist * 5.0) * 0.85;',
    '  float core = smoothstep(0.36, 0.08, dist);',
    '  vec3 col = mix(v_rgb, vec3(1.0), core * 0.85);',
    '  float alpha = clamp(halo + core, 0.0, 1.0);',
    '  gl_FragColor = vec4(col * alpha, alpha);',
    '}'
  ].join('\n');

  var WORLD_VS = [
    'attribute vec3 a_pos; attribute vec4 a_col;',
    'uniform mat4 u_matrix;',
    'varying vec4 v_col;',
    'void main() {',
    '  gl_Position = u_matrix * vec4(a_pos, 1.0);',
    '  v_col = a_col;',
    '}'
  ].join('\n');

  var WORLD_FS = [
    'precision mediump float;',
    'varying vec4 v_col;',
    'void main() {',
    '  gl_FragColor = v_col;',
    '}'
  ].join('\n');

  function pushTri(out, p0, p1, p2, col) {
    out.push(
      p0[0], p0[1], p0[2], col[0], col[1], col[2], col[3],
      p1[0], p1[1], p1[2], col[0], col[1], col[2], col[3],
      p2[0], p2[1], p2[2], col[0], col[1], col[2], col[3]
    );
  }

  function pushQuad(out, a, b, c, d, col) {
    pushTri(out, a, b, c, col);
    pushTri(out, a, c, d, col);
  }

  // Push a 3D ribbon segment in world Mercator units (vertical + horizontal cross for visibility from any angle)
  function pushAirRibbon(out, pts, halfW, col) {
    for (var i = 0; i < pts.length - 1; i++) {
      var p0 = pts[i], p1 = pts[i + 1];
      var dx = p1[0] - p0[0], dy = p1[1] - p0[1];
      var len = Math.sqrt(dx * dx + dy * dy) || 1e-9;
      var nx = (-dy / len) * halfW;
      var ny = (dx / len) * halfW;
      // Horizontal ribbon
      pushQuad(out,
        [p0[0] - nx, p0[1] - ny, p0[2]],
        [p0[0] + nx, p0[1] + ny, p0[2]],
        [p1[0] + nx, p1[1] + ny, p1[2]],
        [p1[0] - nx, p1[1] - ny, p1[2]],
        col
      );
      // Vertical ribbon (for side-on visibility)
      pushQuad(out,
        [p0[0], p0[1], p0[2] - halfW],
        [p0[0], p0[1], p0[2] + halfW],
        [p1[0], p1[1], p1[2] + halfW],
        [p1[0], p1[1], p1[2] - halfW],
        col
      );
    }
  }

  // Sleek Zoom-LOD 3D Light-Pins (far: crisp glowing light-crystal; near: ultra-slim antenna needle + beacon, NO chunky base square!)
  function pushTower(out, base, rad, h, beaconRgb, isRepeater, isFocused, zoom) {
    var x = base[0], y = base[1], z = base[2];
    var closeLod = (zoom == null || zoom >= 11.2);
    var bcHi = [Math.min(1, beaconRgb[0] + 0.28), Math.min(1, beaconRgb[1] + 0.28), Math.min(1, beaconRgb[2] + 0.28), 1.0];
    var bcLo = [Math.min(1, beaconRgb[0] * 0.88 + 0.08), Math.min(1, beaconRgb[1] * 0.88 + 0.08), Math.min(1, beaconRgb[2] * 0.88 + 0.08), 0.96];

    if (isRepeater) {
      var scale = isFocused ? 1.4 : 1.0;
      if (closeLod) {
        // Ultra-slim metallic antenna needle (no chunky pyramid, no ground square)
        var nr = rad * 0.34 * scale;
        var mh = h * 0.92 * scale;
        var mastCol = isFocused ? [0.88, 0.92, 1.0, 0.95] : [0.72, 0.77, 0.90, 0.88];
        var top = [x, y, z + mh];
        pushTri(out, [x - nr, y, z], [x + nr, y, z], top, mastCol);
        pushTri(out, [x, y - nr, z], [x, y + nr, z], top, mastCol);
        // Crisp glowing beacon diamond at tip
        var br = rad * 0.92 * scale;
        var bz = z + mh + br * 0.55;
        var bt = [x, y, bz + br * 1.25], bb = [x, y, bz - br * 1.0];
        var b0 = [x - br, y, bz], b1 = [x, y - br, bz], b2 = [x + br, y, bz], b3 = [x, y + br, bz];
        pushTri(out, b0, b1, bt, bcHi); pushTri(out, b1, b2, bt, bcLo);
        pushTri(out, b2, b3, bt, bcHi); pushTri(out, b3, b0, bt, bcLo);
        pushTri(out, b1, b0, bb, bcLo); pushTri(out, b2, b1, bb, bcHi);
        pushTri(out, b3, b2, bb, bcLo); pushTri(out, b0, b3, bb, bcHi);
      } else {
        // Far/Overview LOD: sleek minimalist glowing light-crystal (~10x fewer triangles, super clean!)
        var fr = rad * 0.72 * scale;
        var fz = z + h * 0.38;
        var ft = [x, y, fz + fr * 1.35], fb = [x, y, fz - fr * 0.9];
        var f0 = [x - fr, y, fz], f1 = [x, y - fr, fz], f2 = [x + fr, y, fz], f3 = [x, y + fr, fz];
        pushTri(out, f0, f1, ft, bcHi); pushTri(out, f1, f2, ft, bcLo);
        pushTri(out, f2, f3, ft, bcHi); pushTri(out, f3, f0, ft, bcLo);
        pushTri(out, f1, f0, fb, bcLo); pushTri(out, f2, f1, fb, bcHi);
        pushTri(out, f3, f2, fb, bcLo); pushTri(out, f0, f3, fb, bcHi);
      }
    } else if (closeLod || isFocused) {
      // Compact sleek pin for companion / room / sensor (only shown when zoomed in so overview stays clean!)
      var pr = rad * 0.62;
      var pz = z + h * 0.35;
      var pt = [x, y, pz + pr * 1.25], pb = [x, y, z];
      var p0 = [x - pr, y, pz], p1 = [x, y - pr, pz], p2 = [x + pr, y, pz], p3 = [x, y + pr, pz];
      pushTri(out, p0, p1, pt, bcHi); pushTri(out, p1, p2, pt, bcLo);
      pushTri(out, p2, p3, pt, bcHi); pushTri(out, p3, p0, pt, bcLo);
      pushTri(out, p1, p0, pb, bcLo); pushTri(out, p2, p1, pb, bcHi);
      pushTri(out, p3, p2, pb, bcLo); pushTri(out, p0, p3, pb, bcHi);
    }
  }

  // Procedural 3D Origami Paper Plane (flies along heading with realistic banking!)
  function pushPaperPlane(out, origin, mScale, headingDeg, pitchDeg, bankDeg) {
    var scale = 140 * mScale; // ~140 m wingspan in Mercator space so it looks crisp in chase-cam
    var hRad = headingDeg * Math.PI / 180;
    var pRad = pitchDeg * Math.PI / 180;
    var bRad = bankDeg * Math.PI / 180;

    // Local coordinates: +Y forward (north when heading=0 -> -MercatorY), +X right (east), +Z up
    function xform(lx, ly, lz) {
      // Roll (bank) around local Y
      var rx = lx * Math.cos(bRad) - lz * Math.sin(bRad);
      var rz = lx * Math.sin(bRad) + lz * Math.cos(bRad);
      var ry = ly;
      // Pitch around local X
      var py = ry * Math.cos(pRad) - rz * Math.sin(pRad);
      var pz = ry * Math.sin(pRad) + rz * Math.cos(pRad);
      var px = rx;
      // Yaw (heading: 0 = North = -y in Mercator, 90 = East = +x)
      var wx = px * Math.cos(hRad) + py * Math.sin(hRad);
      var wy = px * Math.sin(hRad) - py * Math.cos(hRad);
      return [origin[0] + wx * scale, origin[1] + wy * scale, origin[2] + pz * scale];
    }

    var nose = xform(0, 1.35, 0.02);
    var leftTip = xform(-0.95, -0.75, 0.08);
    var rightTip = xform(0.95, -0.75, 0.08);
    var leftFold = xform(-0.18, -0.65, 0.0);
    var rightFold = xform(0.18, -0.65, 0.0);
    var keel = xform(0, -0.72, -0.34);

    // Upper wings (crisp white + violet highlight)
    pushTri(out, nose, leftTip, leftFold, [0.96, 0.97, 1.0, 1.0]);
    pushTri(out, nose, rightFold, rightTip, [0.88, 0.90, 0.98, 1.0]);
    // Inner V-fold & keel (CarinthiaMesh purple/cyan glow)
    pushTri(out, nose, leftFold, keel, [0.55, 0.36, 0.96, 1.0]);
    pushTri(out, nose, keel, rightFold, [0.38, 0.65, 0.98, 1.0]);
  }

  var worldLayer = {
    id: 'cs3d-world',
    type: 'custom',
    renderingMode: '3d',
    onAdd: function (map, gl) {
      var program = gl.createProgram();
      gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, WORLD_VS));
      gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, WORLD_FS));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      this.program = program;
      this.aPos = gl.getAttribLocation(program, 'a_pos');
      this.aCol = gl.getAttribLocation(program, 'a_col');
      this.uMat = gl.getUniformLocation(program, 'u_matrix');

      var bProg = gl.createProgram();
      gl.attachShader(bProg, compile(gl, gl.VERTEX_SHADER, BEACON_VS));
      gl.attachShader(bProg, compile(gl, gl.FRAGMENT_SHADER, BEACON_FS));
      gl.linkProgram(bProg);
      if (!gl.getProgramParameter(bProg, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(bProg));
      this.bProg = bProg;
      this.baPos = gl.getAttribLocation(bProg, 'a_pos');
      this.baCol = gl.getAttribLocation(bProg, 'a_col');
      this.buMat = gl.getUniformLocation(bProg, 'u_matrix');
      this.buScale = gl.getUniformLocation(bProg, 'u_scale');

      this.staticBuf = gl.createBuffer();
      this.beaconBuf = gl.createBuffer();
      this.spotBuf = gl.createBuffer();
      this.dynBuf = gl.createBuffer();
      this.staticCount = 0;
      this.beaconCount = 0;
      this.staticOrigin = [0, 0, 0];
      this.builtEx = -1;
      this.vao = typeof gl.createVertexArray === 'function' ? gl.createVertexArray() : null;
      state.worldDirty = true;
    },
    onRemove: function (map, gl) {
      if (this.staticBuf) gl.deleteBuffer(this.staticBuf);
      if (this.beaconBuf) gl.deleteBuffer(this.beaconBuf);
      if (this.spotBuf) gl.deleteBuffer(this.spotBuf);
      if (this.dynBuf) gl.deleteBuffer(this.dynBuf);
      if (this.vao) gl.deleteVertexArray(this.vao);
      if (this.program) gl.deleteProgram(this.program);
      if (this.bProg) gl.deleteProgram(this.bProg);
    },
    rebuildStatic: function (gl, MC, zoom, ex) {
      var center = state.map.getCenter();
      var originM = MC.fromLngLat([center.lng, center.lat], 0);
      var origin = [originM.x, originM.y, originM.z];
      var mScale = originM.meterInMercatorCoordinateUnits();
      var scaleFactor = Math.max(0.75, Math.min(4.0, Math.pow(2, 11.4 - zoom) * 0.72));

      var beacons = [];
      var verts = [];

      // 1. Pure WebGL Glow-Beacons (1 vertex per node -> matches packet glow style, ~40x faster on old tablets!)
      state.nodes.forEach(function (node) {
        var c = coordinates(node);
        if (!c) return;
        var role = String(node.role || 'unknown').toLowerCase();
        if (!matchesRole(role)) return;
        var key = nodeKey(node);
        var elev = (cachedNodeElev(key, c) + (role === 'repeater' ? 28 : 14)) * ex;
        var m = MC.fromLngLat(c, elev);
        var rgb = hexRgb(nodeBeaconColor(role, key, node.name, c));
        var isFocused = Boolean(state.focusedKey && key === state.focusedKey);
        var ptSize = isFocused ? 24.0 : (role === 'repeater' ? 16.5 : (role === 'room' ? 13.5 : 9.5));
        beacons.push(m.x - origin[0], m.y - origin[1], m.z - origin[2], rgb[0], rgb[1], rgb[2], ptSize);
      });

      // 2. Straight 3D Reach Beams (1 razor-sharp straight segment mast-to-mast!)
      if (state.reachData && state.reachData.links3d) {
        var reachW = 12 * scaleFactor * mScale;
        var mastOffsetM = Math.max(25, 85 * scaleFactor);
        state.reachData.links3d.forEach(function (lk) {
          var pA = MC.fromLngLat(lk.a, (lk.elevA + mastOffsetM) * ex);
          var pB = MC.fromLngLat(lk.b, (lk.elevB + mastOffsetM) * ex);
          var pts = [
            [pA.x - origin[0], pA.y - origin[1], pA.z - origin[2]],
            [pB.x - origin[0], pB.y - origin[1], pB.z - origin[2]]
          ];
          var col = lk.bidir ? [0.13, 0.83, 0.93, 0.92] : [0.96, 0.62, 0.04, 0.72];
          pushAirRibbon(verts, pts, reachW * (lk.bidir ? 1.15 : 0.8), col);
        });
      }

      // 3. Straight 3D Line-of-Sight Laser Beam (mast-to-mast + red impact beacon)
      if (state.losResult) {
        var lr = state.losResult;
        var pLA = MC.fromLngLat(lr.a.coord, (lr.elevA + 18) * ex);
        var pLB = MC.fromLngLat(lr.b.coord, (lr.elevB + 18) * ex);
        var losPts = [
          [pLA.x - origin[0], pLA.y - origin[1], pLA.z - origin[2]],
          [pLB.x - origin[0], pLB.y - origin[1], pLB.z - origin[2]]
        ];
        var losCol = lr.clear ? [0.13, 0.94, 0.45, 0.96] : [0.98, 0.22, 0.22, 0.96];
        pushAirRibbon(verts, losPts, 18 * scaleFactor * mScale, losCol);
        if (!lr.clear && lr.hitCoord) {
          var hm = MC.fromLngLat(lr.hitCoord, (lr.hitElev + 25) * ex);
          beacons.push(hm.x - origin[0], hm.y - origin[1], hm.z - origin[2], 1.0, 0.18, 0.18, 26.0);
        }
      }

      this.staticOrigin = origin;
      this.staticCount = verts.length / 7;
      this.beaconCount = beacons.length / 7;
      this.builtEx = ex;
      state.worldDirty = false;

      if (this.staticCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.staticBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(verts), gl.STATIC_DRAW);
      }
      if (this.beaconCount > 0) {
        gl.bindBuffer(gl.ARRAY_BUFFER, this.beaconBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(beacons), gl.STATIC_DRAW);
      }
    },
    render: function (gl, args) {
      if (!state.map || !state.maplibregl) return;
      var MC = state.maplibregl.MercatorCoordinate;
      var zoom = state.map.getZoom();
      var ex = currentEx();

      // ZERO rebuilds during zoom/pan/glide -> only when nodes/health/reach/exaggeration actually change!
      var needRebuild = (this.beaconCount === 0 && state.nodes.size > 0) ||
        (!state.isFlying && (state.worldDirty || Math.abs(ex - this.builtEx) > 0.001));
      if (needRebuild) {
        this.rebuildStatic(gl, MC, zoom, ex);
      }

      var hasPulses = Boolean(state.prefs.arcsEnabled && state.pulses.length > 0 && currentQuality() !== 'ultra');
      var focusNode = state.focusedKey ? state.nodes.get(state.focusedKey) : null;
      var focusCoord = focusNode ? coordinates(focusNode) : null;
      var activeRoute = (state.tvFeaturedRoute && state.routes.indexOf(state.tvFeaturedRoute) !== -1) ? state.tvFeaturedRoute : null;
      if (this.beaconCount === 0 && this.staticCount === 0 && !hasPulses && !focusCoord && !activeRoute) return;

      var matrix = args && args.defaultProjectionData ? args.defaultProjectionData.mainMatrix
        : (args && args.modelViewProjectionMatrix) || args;

      if (this.vao) gl.bindVertexArray(this.vao);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);

      var stride = 28;
      var mvpOrigin = translated(matrix, this.staticOrigin);

      // 1. Draw 3D Reach / LOS Ribbons (if any)
      if (this.staticCount > 0) {
        gl.useProgram(this.program);
        gl.enable(gl.DEPTH_TEST);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.enableVertexAttribArray(this.aPos);
        gl.enableVertexAttribArray(this.aCol);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.staticBuf);
        gl.vertexAttribPointer(this.aPos, 3, gl.FLOAT, false, stride, 0);
        gl.vertexAttribPointer(this.aCol, 4, gl.FLOAT, false, stride, 12);
        gl.uniformMatrix4fv(this.uMat, false, mvpOrigin);
        gl.drawArrays(gl.TRIANGLES, 0, this.staticCount);
        gl.disableVertexAttribArray(this.aPos);
        gl.disableVertexAttribArray(this.aCol);
      }

      // 2. Draw Glowing WebGL Node Beacons (same luminous halo + white core aesthetic as packet comets!)
      if (this.beaconCount > 0) {
        gl.useProgram(this.bProg);
        gl.enable(gl.DEPTH_TEST);
        gl.depthMask(false);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        var dpr = targetPixelRatio();
        var zoomScale = Math.max(0.65, Math.min(1.25, 0.58 + (zoom - 7.5) * 0.11)) * (currentQuality() === 'ultra' ? 0.72 : 1.0);
        gl.enableVertexAttribArray(this.baPos);
        gl.enableVertexAttribArray(this.baCol);
        gl.bindBuffer(gl.ARRAY_BUFFER, this.beaconBuf);
        gl.vertexAttribPointer(this.baPos, 3, gl.FLOAT, false, stride, 0);
        gl.vertexAttribPointer(this.baCol, 4, gl.FLOAT, false, stride, 12);
        gl.uniformMatrix4fv(this.buMat, false, mvpOrigin);
        gl.uniform1f(this.buScale, dpr * zoomScale);
        gl.drawArrays(gl.POINTS, 0, this.beaconCount);
        gl.depthMask(true);
        gl.disableVertexAttribArray(this.baPos);
        gl.disableVertexAttribArray(this.baCol);
      }

      // 3. Draw expanding 3D WebGL Hop Pulse Rings + Focus Spotlight Target Ring (ZERO GeoJSON drape!)
      if (hasPulses || focusCoord) {
        gl.useProgram(this.program);
        gl.disable(gl.DEPTH_TEST);
        gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
        gl.enableVertexAttribArray(this.aPos);
        gl.enableVertexAttribArray(this.aCol);
        var nowP = performance.now();
        var pOrigin = this.staticOrigin;
        var pCenter = state.map.getCenter();
        var pmScale = MC.fromLngLat([pCenter.lng, pCenter.lat], 0).meterInMercatorCoordinateUnits();
        var pScaleFactor = Math.max(0.75, Math.min(6.0, Math.pow(2, 11.4 - zoom) * 0.8));
        var pVerts = [];
        var segs = isLowPowerDevice() ? 16 : 24;
        function pushRing(cx, cy, cz, rIn, rOut, col) {
          for (var si = 0; si < segs; si++) {
            var a0 = (si / segs) * Math.PI * 2;
            var a1 = ((si + 1) / segs) * Math.PI * 2;
            var c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
            pushQuad(pVerts,
              [cx + c0 * rIn, cy + s0 * rIn, cz],
              [cx + c0 * rOut, cy + s0 * rOut, cz],
              [cx + c1 * rOut, cy + s1 * rOut, cz],
              [cx + c1 * rIn, cy + s1 * rIn, cz],
              col
            );
          }
        }
        if (hasPulses) {
          for (var pi = 0; pi < state.pulses.length; pi++) {
            var p = state.pulses[pi];
            var pt = (nowP - p.born) / PULSE_MS;
            if (pt < 0 || pt >= 1) continue;
            var pease = 1 - Math.pow(1 - pt, 3);
            var pRgb = p.rgb || (p.rgb = hexRgb(p.hex));
            var pAlpha = (1 - pt) * 0.85;
            var pElev = (p.elev != null ? p.elev : (p.elev = groundElevation(p.coord) + 35)) * ex;
            var pm = MC.fromLngLat(p.coord, pElev);
            var rOut = (140 + 780 * pease) * pScaleFactor * pmScale;
            var rIn = Math.max(0, rOut - 75 * pScaleFactor * pmScale);
            pushRing(pm.x - pOrigin[0], pm.y - pOrigin[1], pm.z - pOrigin[2], rIn, rOut, [pRgb[0], pRgb[1], pRgb[2], pAlpha]);
          }
        }
        if (focusCoord) {
          var fRole = String(focusNode.role || 'unknown').toLowerCase();
          var fRgb = hexRgb(nodeBeaconColor(fRole, state.focusedKey, focusNode.name, focusCoord));
          var fElev = (cachedNodeElev(state.focusedKey, focusCoord) + 32) * ex;
          var fm = MC.fromLngLat(focusCoord, fElev);
          var fx = fm.x - pOrigin[0], fy = fm.y - pOrigin[1], fz = fm.z - pOrigin[2];
          // Clean luminous inner target ring + gentle expanding halo (no dark backing ring)
          var fBaseR = 175 * pScaleFactor * pmScale;
          var fThick = 34 * pScaleFactor * pmScale;
          pushRing(fx, fy, fz, Math.max(0, fBaseR - fThick * 0.65), fBaseR + fThick * 0.65, [
            Math.min(1, fRgb[0] * 0.45 + 0.55),
            Math.min(1, fRgb[1] * 0.45 + 0.55),
            Math.min(1, fRgb[2] * 0.45 + 0.55),
            0.88
          ]);
          if (currentQuality() !== 'ultra') {
            var cyc = (nowP % 2200) / 2200;
            var easeC = 1 - Math.pow(1 - cyc, 3);
            var prOut = (200 + 680 * easeC) * pScaleFactor * pmScale;
            var prIn = Math.max(0, prOut - 55 * pScaleFactor * pmScale);
            var pCol = [
              Math.min(1, fRgb[0] * 0.6 + 0.4),
              Math.min(1, fRgb[1] * 0.6 + 0.45),
              Math.min(1, fRgb[2] * 0.6 + 0.5),
              (1 - cyc) * 0.78
            ];
            pushRing(fx, fy, fz, prIn, prOut, pCol);
          }
        }
        if (pVerts.length > 0) {
          gl.bindBuffer(gl.ARRAY_BUFFER, this.dynBuf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(pVerts), gl.DYNAMIC_DRAW);
          gl.vertexAttribPointer(this.aPos, 3, gl.FLOAT, false, stride, 0);
          gl.vertexAttribPointer(this.aCol, 4, gl.FLOAT, false, stride, 12);
          gl.uniformMatrix4fv(this.uMat, false, mvpOrigin);
          gl.drawArrays(gl.TRIANGLES, 0, pVerts.length / 7);
        }
        gl.enable(gl.DEPTH_TEST);
        gl.disableVertexAttribArray(this.aPos);
        gl.disableVertexAttribArray(this.aCol);
      }

      // 4. Draw Spotlight Super-Beacons (focused node & active TV route hops) on top with DEPTH_TEST off so they NEVER clip into peaks!
      if (focusCoord || activeRoute) {
        var spotVerts = [];
        var sOrigin = this.staticOrigin;
        if (focusCoord) {
          var sRole = String(focusNode.role || 'unknown').toLowerCase();
          var sRgb = hexRgb(nodeBeaconColor(sRole, state.focusedKey, focusNode.name, focusCoord));
          var sElev = (cachedNodeElev(state.focusedKey, focusCoord) + 34) * ex;
          var sm = MC.fromLngLat(focusCoord, sElev);
          spotVerts.push(sm.x - sOrigin[0], sm.y - sOrigin[1], sm.z - sOrigin[2], sRgb[0], sRgb[1], sRgb[2], 34.0);
        }
        if (activeRoute && activeRoute.coords && activeRoute.coords.length) {
          var aRgb = activeRoute.rgb || hexRgb(activeRoute.hex || '#38bdf8');
          for (var ai = 0; ai < activeRoute.coords.length; ai++) {
            var ac = activeRoute.coords[ai];
            var aElev = (groundElevation(ac) + 34) * ex;
            var am = MC.fromLngLat(ac, aElev);
            spotVerts.push(am.x - sOrigin[0], am.y - sOrigin[1], am.z - sOrigin[2], aRgb[0], aRgb[1], aRgb[2], 25.0);
          }
        }
        if (spotVerts.length > 0) {
          gl.useProgram(this.bProg);
          gl.disable(gl.DEPTH_TEST);
          gl.depthMask(false);
          gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          var sDpr = targetPixelRatio();
          var sZoom = Math.max(0.85, Math.min(1.35, 0.72 + (zoom - 7.5) * 0.11));
          gl.enableVertexAttribArray(this.baPos);
          gl.enableVertexAttribArray(this.baCol);
          gl.bindBuffer(gl.ARRAY_BUFFER, this.spotBuf);
          gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(spotVerts), gl.DYNAMIC_DRAW);
          gl.vertexAttribPointer(this.baPos, 3, gl.FLOAT, false, stride, 0);
          gl.vertexAttribPointer(this.baCol, 4, gl.FLOAT, false, stride, 12);
          gl.uniformMatrix4fv(this.buMat, false, mvpOrigin);
          gl.uniform1f(this.buScale, sDpr * sZoom);
          gl.drawArrays(gl.POINTS, 0, spotVerts.length / 7);
          gl.enable(gl.DEPTH_TEST);
          gl.depthMask(true);
          gl.disableVertexAttribArray(this.baPos);
          gl.disableVertexAttribArray(this.baCol);
        }
      }

      if (this.vao) gl.bindVertexArray(null);
    }
  };

  // ---- Live packet routes (3D WebGL arcs) --------------------------------
  var HOP_MS = 520, HOLD_MS = 2400, FADE_MS = 1400, MAX_ROUTES = 56;
  var PULSE_MS = 1100, TRAIL = 2.4, BASE_ALPHA = 0.22;

  function arcSteps() {
    var q = currentQuality();
    return q === 'ultra' ? 10 : (q === 'medium' ? 12 : 20);
  }
  function typeColor(name) {
    var colors = window.TYPE_COLORS || FALLBACK_COLORS;
    return colors[name] || FALLBACK_COLORS[name] || '#e5e7eb';
  }
  function nodeCoord(pubkey, fallback) {
    var node = pubkey && (state.nodes.get(pubkey) || state.nodes.get(String(pubkey).toLowerCase()));
    return coordinates(node) || coordinates(fallback);
  }
  function packetPayload(pkt) {
    if (!pkt) return {};
    if (pkt.decoded && pkt.decoded.payload) return pkt.decoded.payload;
    if (typeof pkt.decoded_json === 'string' && pkt.decoded_json) {
      try { return JSON.parse(pkt.decoded_json) || {}; } catch (_) {}
    }
    return {};
  }

  function packetType(pkt) {
    var payload = packetPayload(pkt);
    return (pkt && pkt.decoded && pkt.decoded.header && pkt.decoded.header.payloadTypeName) || payload.type || 'UNKNOWN';
  }

  function resolveHopLocal(hopHex, refCoord) {
    var prefix = String(hopHex || '').trim().toLowerCase();
    if (!prefix) return null;
    var best = null, bestScore = Infinity;
    var ref = refCoord || [14.3, 46.7];
    state.nodes.forEach(function (node, key) {
      if (key.toLowerCase().indexOf(prefix) !== 0) return;
      var c = coordinates(node);
      if (!c) return;
      var role = String(node.role || '').toLowerCase();
      var roleBonus = (role === 'repeater' || role === 'room') ? 0 : 120000;
      var d = haversine(ref, c) + roleBonus;
      if (d < bestScore) { bestScore = d; best = { key: key, coord: c, name: node.name || key.slice(0, 10) }; }
    });
    return best;
  }

  function routeFor(pkt) {
    if (!pkt) return null;
    var hops = null, resolved = null;
    try { hops = typeof window.getParsedPath === 'function' ? getParsedPath(pkt) : pkt._parsedPath; } catch (_) { hops = pkt._parsedPath; }
    if (!Array.isArray(hops) || !hops.length) hops = (pkt.decoded && pkt.decoded.path && pkt.decoded.path.hops) || [];
    if ((!Array.isArray(hops) || !hops.length) && typeof pkt.path_json === 'string') {
      try { hops = JSON.parse(pkt.path_json); } catch (_) { hops = []; }
    }
    var payload = packetPayload(pkt);
    var senderOk = payload.lat != null && payload.lon != null && !(Number(payload.lat) === 0 && Number(payload.lon) === 0);
    var coords = [];
    var names = [];
    if (senderOk) {
      coords.push([Number(payload.lon), Number(payload.lat)]);
      names.push(payload.name || payload.sender || 'Sender');
    } else if (payload.pubKey) {
      var sc = nodeCoord(payload.pubKey, null);
      if (sc) {
        coords.push(sc);
        var sn = state.nodes.get(payload.pubKey) || state.nodes.get(String(payload.pubKey).toLowerCase());
        names.push((sn && sn.name) || String(payload.pubKey).slice(0, 8));
      }
    }

    // 1. Prefer CoreScope's server-resolved full 64-char pubkey path if present!
    var srvResolved = Array.isArray(pkt.resolved_path) ? pkt.resolved_path : null;
    if (srvResolved && srvResolved.length) {
      for (var ri = 0; ri < srvResolved.length; ri++) {
        var rpk = srvResolved[ri];
        var hitC = null, hitName = '';
        if (rpk) {
          hitC = nodeCoord(rpk, null);
          var rnd = state.nodes.get(rpk) || state.nodes.get(String(rpk).toLowerCase());
          hitName = (rnd && rnd.name) || String(rpk).slice(0, 8);
        } else if (Array.isArray(hops) && hops[ri]) {
          var refR = coords.length ? coords[coords.length - 1] : [14.3, 46.7];
          var locH = resolveHopLocal(hops[ri], refR);
          if (locH) { hitC = locH.coord; hitName = locH.name; }
        }
        if (hitC) {
          var lastR = coords[coords.length - 1];
          if (!lastR || lastR[0] !== hitC[0] || lastR[1] !== hitC[1]) {
            coords.push(hitC);
            names.push(hitName);
          }
        }
      }
    } else if (Boolean(window.HopResolver && typeof HopResolver.ready === 'function' && HopResolver.ready()) && Array.isArray(hops) && hops.length) {
      try { resolved = typeof window.getResolvedPath === 'function' ? getResolvedPath(pkt) : pkt._parsedResolvedPath; } catch (_) {}
      var map = null;
      try {
        map = resolved && resolved.length === hops.length
          ? HopResolver.resolveFromServer(hops, resolved)
          : HopResolver.resolve(hops, senderOk ? payload.lat : null, senderOk ? payload.lon : null, null, null, null);
      } catch (_) { map = null; }
      hops.forEach(function (hop) {
        var r = map && map[hop];
        if (!r || !r.pubkey || r.unreliable) return;
        var cand = (r.candidates || []).filter(function (c) { return c.pubkey === r.pubkey; })[0];
        var c = nodeCoord(r.pubkey, cand);
        if (!c) return;
        var last = coords[coords.length - 1];
        if (!last || last[0] !== c[0] || last[1] !== c[1]) {
          coords.push(c);
          var nd = state.nodes.get(r.pubkey) || state.nodes.get(String(r.pubkey).toLowerCase());
          names.push((nd && nd.name) || (cand && cand.name) || String(hop));
        }
      });
    } else if (Array.isArray(hops) && hops.length) {
      // Built-in local resolver fallback (works standalone on #/3d even without visiting #/live first!)
      hops.forEach(function (hop) {
        var ref = coords.length ? coords[coords.length - 1] : [14.3, 46.7];
        var hit = resolveHopLocal(hop, ref);
        if (!hit) return;
        var last = coords[coords.length - 1];
        if (!last || last[0] !== hit.coord[0] || last[1] !== hit.coord[1]) {
          coords.push(hit.coord);
          names.push(hit.name);
        }
      });
    }

    // If we only have 1 hop/point so far, connect to the receiving observer if known
    if (coords.length === 1 && pkt.observer_id) {
      var obsC = nodeCoord(pkt.observer_id, null);
      if (obsC && (obsC[0] !== coords[0][0] || obsC[1] !== coords[0][1])) {
        coords.push(obsC);
        names.push(pkt.observer_name || 'Observer');
      }
    }

    if (coords.length < 2) return null;
    var typeName = packetType(pkt);
    var isMultiByte = Array.isArray(hops) && hops.length > 0 && hops.every(function (h) {
      return String(h || '').trim().length >= 4;
    });
    return {
      coords: coords,
      names: names,
      hopsCount: Array.isArray(hops) ? hops.length : Math.max(0, coords.length - 1),
      isMultiByte: isMultiByte,
      hex: typeColor(typeName),
      key: (pkt.hash || pkt.id || '') + '|' + (Array.isArray(hops) ? hops.join(',') : '')
    };
  }

  function addPulse(coord, hex) {
    if (!state.prefs.arcsEnabled || document.hidden) return;
    state.pulses.push({ coord: coord, hex: hex, born: performance.now() });
    if (state.pulses.length > 100) state.pulses.splice(0, state.pulses.length - 100);
    startAnimation();
  }

  function senderPulse(pkt) {
    var payload = (pkt && pkt.decoded && pkt.decoded.payload) || {};
    var c = coordinates(payload);
    if (c) addPulse(c, typeColor(packetType(pkt)));
  }

  function recordTvPacketRate(pkt) {
    if (!state.tvActive || !pkt) return;
    var h = String(pkt.hash || pkt.id || '');
    if (h) {
      if (state.tvCountedHashes.has(h)) return;
      state.tvCountedHashes.add(h);
      if (state.tvCountedHashes.size > 600) state.tvCountedHashes.clear();
    }
    state.tvPktTimes.push(Date.now());
  }

  function addRoute(pkt) {
    if (!state.prefs.arcsEnabled || document.hidden) return false;
    if (state.tvActive) recordTvPacketRate(pkt);
    var route = routeFor(pkt);
    var typeName = packetType(pkt);
    if (!route) {
      if (!state.tvActive) senderPulse(pkt);
      return false;
    }
    var now = performance.now();
    // In Panorama TV mode:
    //  - 3+ hop non-ANON_REQ routes are staged for 5s and choreographed at 100% brightness
    //  - All other live routes still fly quietly in the background at 20% opacity so the mesh looks alive!
    if (state.tvActive) {
      if (typeName !== 'ANON_REQ' && route.isMultiByte && route.hopsCount >= 3 && route.coords.length >= 3) {
        stageTvRoute(pkt, route);
        return true;
      }
      // In Ultra-Perf mode: skip 20% ambient background arcs completely for max FPS!
      if (currentQuality() === 'ultra') return false;
      if (state.routeSeen.has(route.key) && now - state.routeSeen.get(route.key) < 15000) return false;
      state.routeSeen.set(route.key, now);
      if (state.routeSeen.size > 400) state.routeSeen.forEach(function (t, k) { if (now - t > 15000) state.routeSeen.delete(k); });
      route.rgb = hexRgb(route.hex);
      route.born = now;
      route.pulsed = route.coords.length; // no distracting pulse rings on ambient background arcs
      route.opacityMul = 0.20;
      route.holdMs = 1800;
      buildArcGeometry(route);
      state.routes.push(route);
      if (state.routes.length > MAX_ROUTES) dropRoutes(state.routes.splice(0, state.routes.length - MAX_ROUTES));
      startAnimation();
      return true;
    }
    if (state.routeSeen.has(route.key) && now - state.routeSeen.get(route.key) < 15000) return false;
    state.routeSeen.set(route.key, now);
    if (state.routeSeen.size > 400) state.routeSeen.forEach(function (t, k) { if (now - t > 15000) state.routeSeen.delete(k); });
    route.rgb = hexRgb(route.hex);
    route.born = now;
    route.pulsed = -1;
    buildArcGeometry(route);
    state.routes.push(route);
    if (state.routes.length > MAX_ROUTES) dropRoutes(state.routes.splice(0, state.routes.length - MAX_ROUTES));
    startAnimation();
    return true;
  }

  function dropRoutes(list) {
    var gl = state.gl;
    list.forEach(function (r) { if (gl && r.buffer) gl.deleteBuffer(r.buffer); r.buffer = null; });
  }

  function buildArcGeometry(route) {
    var MC = state.maplibregl.MercatorCoordinate;
    var pts = [], coords = route.coords, steps = arcSteps();
    var ex = state.terrainEnabled ? state.prefs.exaggeration : 1.0;
    var ground = coords.map(function (c) { return (groundElevation(c) + 25) * ex; });
    for (var s = 0; s < coords.length - 1; s++) {
      var a = coords[s], b = coords[s + 1];
      var height = Math.max(350, Math.min(9000, haversine(a, b) * 0.16));
      for (var i = s === 0 ? 0 : 1; i <= steps; i++) {
        var t = i / steps;
        var lng = a[0] + (b[0] - a[0]) * t, lat = a[1] + (b[1] - a[1]) * t;
        var alt = ground[s] + (ground[s + 1] - ground[s]) * t + height * Math.sin(Math.PI * t);
        var m = MC.fromLngLat([lng, lat], alt);
        pts.push([m.x, m.y, m.z, s + t]);
      }
    }
    var o = pts[0];
    route.origin = [o[0], o[1], o[2]];
    var data = new Float32Array(pts.length * 2 * 8);
    for (var k = 0; k < pts.length; k++) {
      var p = pts[k], n;
      if (k < pts.length - 1) n = pts[k + 1];
      else { var q = pts[k - 1]; n = [2 * p[0] - q[0], 2 * p[1] - q[1], 2 * p[2] - q[2]]; }
      for (var side = -1; side <= 1; side += 2) {
        var off = (k * 2 + (side > 0 ? 1 : 0)) * 8;
        data[off] = p[0] - o[0]; data[off + 1] = p[1] - o[1]; data[off + 2] = p[2] - o[2];
        data[off + 3] = n[0] - o[0]; data[off + 4] = n[1] - o[1]; data[off + 5] = n[2] - o[2];
        data[off + 6] = side; data[off + 7] = p[3];
      }
    }
    route.data = data;
    route.pts3d = pts;
    route.vertexCount = pts.length * 2;
    route.segments = coords.length - 1;
  }

  var ARC_VS = [
    'attribute vec3 a_pos; attribute vec3 a_next; attribute float a_side; attribute float a_u;',
    'uniform mat4 u_matrix; uniform vec2 u_res; uniform float u_width;',
    'varying float v_u; varying float v_side;',
    'void main() {',
    '  vec4 c = u_matrix * vec4(a_pos, 1.0);',
    '  vec4 n = u_matrix * vec4(a_next, 1.0);',
    '  vec2 sc = c.xy / max(c.w, 1e-6) * u_res;',
    '  vec2 sn = n.xy / max(n.w, 1e-6) * u_res;',
    '  vec2 d = sn - sc; if (length(d) < 1e-5) d = vec2(1.0, 0.0);',
    '  d = normalize(d);',
    '  vec2 nrm = vec2(-d.y, d.x);',
    '  gl_Position = c + vec4(nrm * a_side * u_width * 2.0 / u_res * c.w, 0.0, 0.0);',
    '  v_u = a_u; v_side = a_side;',
    '}'
  ].join('\n');

  var ARC_FS = [
    'precision mediump float;',
    'uniform vec3 u_color; uniform float u_head; uniform float u_opacity; uniform float u_trail; uniform float u_base; uniform float u_core;',
    'varying float v_u; varying float v_side;',
    'void main() {',
    '  if (v_u > u_head) discard;',
    '  float comet = exp(-(u_head - v_u) * u_trail);',
    '  float a = max(u_base, comet);',
    '  float edge = 1.0 - abs(v_side);',
    '  float profile = u_core > 0.5 ? smoothstep(0.0, 0.7, edge) : edge * edge;',
    '  vec3 col = mix(u_color, vec3(1.0), comet * 0.7 * u_core);',
    '  float alpha = a * profile * u_opacity;',
    '  gl_FragColor = vec4(col * alpha, alpha);',
    '}'
  ].join('\n');

  function routeTiming(r, now) {
    var hold = r.holdMs || HOLD_MS;
    var travel = HOP_MS * r.segments, age = now - r.born;
    var head = Math.min(r.segments, (age / travel) * r.segments);
    var opacity = age < travel + hold ? 1 : Math.max(0, 1 - (age - travel - hold) / FADE_MS);
    return { head: head, opacity: opacity, done: age > travel + hold + FADE_MS };
  }

  var arcLayer = {
    id: 'cs3d-arcs',
    type: 'custom',
    renderingMode: '3d',
    onAdd: function (map, gl) {
      state.gl = gl;
      var program = gl.createProgram();
      gl.attachShader(program, compile(gl, gl.VERTEX_SHADER, ARC_VS));
      gl.attachShader(program, compile(gl, gl.FRAGMENT_SHADER, ARC_FS));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
      this.program = program;
      this.attr = {};
      ['a_pos', 'a_next', 'a_side', 'a_u'].forEach(function (n) { this.attr[n] = gl.getAttribLocation(program, n); }, this);
      this.uni = {};
      ['u_matrix', 'u_res', 'u_width', 'u_color', 'u_head', 'u_opacity', 'u_trail', 'u_base', 'u_core'].forEach(function (n) { this.uni[n] = gl.getUniformLocation(program, n); }, this);
      this.vao = typeof gl.createVertexArray === 'function' ? gl.createVertexArray() : null;
    },
    onRemove: function (map, gl) {
      dropRoutes(state.routes);
      if (this.vao) gl.deleteVertexArray(this.vao);
      if (this.program) gl.deleteProgram(this.program);
      state.gl = null;
    },
    render: function (gl, args) {
      if (!state.prefs.arcsEnabled || !state.routes.length) return;
      var matrix = args && args.defaultProjectionData ? args.defaultProjectionData.mainMatrix
        : (args && args.modelViewProjectionMatrix) || args;
      var now = performance.now(), self = this, u = this.uni, at = this.attr;
      if (this.vao) gl.bindVertexArray(this.vao);
      gl.useProgram(this.program);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.enable(gl.BLEND);
      gl.uniform2f(u.u_res, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.uniform1f(u.u_trail, TRAIL);
      var ratio = Math.min(window.devicePixelRatio || 1, isMobileViewport() ? 1.5 : 2);
      state.routes.forEach(function (r) {
        var t = routeTiming(r, now);
        if (t.done || t.head <= 0) return;
        if (!r.buffer) {
          r.buffer = gl.createBuffer();
          gl.bindBuffer(gl.ARRAY_BUFFER, r.buffer);
          gl.bufferData(gl.ARRAY_BUFFER, r.data, gl.STATIC_DRAW);
        } else gl.bindBuffer(gl.ARRAY_BUFFER, r.buffer);
        var stride = 32;
        gl.enableVertexAttribArray(at.a_pos); gl.vertexAttribPointer(at.a_pos, 3, gl.FLOAT, false, stride, 0);
        gl.enableVertexAttribArray(at.a_next); gl.vertexAttribPointer(at.a_next, 3, gl.FLOAT, false, stride, 12);
        gl.enableVertexAttribArray(at.a_side); gl.vertexAttribPointer(at.a_side, 1, gl.FLOAT, false, stride, 24);
        gl.enableVertexAttribArray(at.a_u); gl.vertexAttribPointer(at.a_u, 1, gl.FLOAT, false, stride, 28);
        gl.uniformMatrix4fv(u.u_matrix, false, translated(matrix, r.origin));
        gl.uniform3f(u.u_color, r.rgb[0], r.rgb[1], r.rgb[2]);
        gl.uniform1f(u.u_head, t.head);
        var opMul = r.opacityMul != null ? r.opacityMul : 1.0;
        if (currentQuality() !== 'ultra') {
          gl.blendFunc(gl.ONE, gl.ONE);
          gl.uniform1f(u.u_width, 7.0 * ratio);
          gl.uniform1f(u.u_opacity, 0.52 * t.opacity * opMul);
          gl.uniform1f(u.u_base, BASE_ALPHA * 0.8);
          gl.uniform1f(u.u_core, 0.0);
          gl.drawArrays(gl.TRIANGLE_STRIP, 0, r.vertexCount);
        }
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1f(u.u_width, (currentQuality() === 'ultra' ? 2.4 : 1.7) * ratio);
        gl.uniform1f(u.u_opacity, t.opacity * opMul);
        gl.uniform1f(u.u_base, BASE_ALPHA * 1.8);
        gl.uniform1f(u.u_core, 1.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, r.vertexCount);

        // Update 3D floating packet callout pinned directly to the flying comet head!
        if (r === state.tvFeaturedRoute && state.tvPktTagEl && r.pts3d && r.pts3d.length) {
          var pts = r.pts3d;
          var idxF = Math.min(pts.length - 1, Math.max(0, (t.head / Math.max(1, r.segments)) * (pts.length - 1)));
          var i0 = Math.floor(idxF), i1 = Math.min(pts.length - 1, i0 + 1), fr = idxF - i0;
          var hx = pts[i0][0] + (pts[i1][0] - pts[i0][0]) * fr;
          var hy = pts[i0][1] + (pts[i1][1] - pts[i0][1]) * fr;
          var hz = pts[i0][2] + (pts[i1][2] - pts[i0][2]) * fr;
          var cx = matrix[0] * hx + matrix[4] * hy + matrix[8] * hz + matrix[12];
          var cy = matrix[1] * hx + matrix[5] * hy + matrix[9] * hz + matrix[13];
          var cw = matrix[3] * hx + matrix[7] * hy + matrix[11] * hz + matrix[15];
          if (cw > 0.0001 && t.opacity > 0.05) {
            var cssW = state.overlay ? state.overlay.clientWidth : window.innerWidth;
            var cssH = state.overlay ? state.overlay.clientHeight : window.innerHeight;
            var sx = (cx / cw * 0.5 + 0.5) * cssW;
            var sy = (1 - (cy / cw * 0.5 + 0.5)) * cssH;
            state.tvPktTagEl.style.opacity = String(Math.min(1, t.opacity).toFixed(2));
            state.tvPktTagEl.style.transform = 'translate(-50%, -135%) translate3d(' + sx.toFixed(1) + 'px,' + sy.toFixed(1) + 'px,0)';
          } else {
            state.tvPktTagEl.style.opacity = '0';
          }
        }
      });
      if (state.tvPktTagEl && (!state.tvFeaturedRoute || state.routes.indexOf(state.tvFeaturedRoute) === -1)) {
        state.tvPktTagEl.style.opacity = '0';
      }
      [at.a_pos, at.a_next, at.a_side, at.a_u].forEach(function (i) { gl.disableVertexAttribArray(i); });
      if (self.vao) gl.bindVertexArray(null);
    }
  };

  function pulseFeatures(now) {
    var features = [];
    state.pulses = state.pulses.filter(function (p) {
      var t = (now - p.born) / PULSE_MS;
      if (t >= 1) return false;
      var ease = 1 - Math.pow(1 - t, 3);
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: p.coord },
        properties: { color: p.hex, r: 3 + 22 * ease, o: 1 - t, core: Math.max(0, 1 - t * 2.2) }
      });
      return true;
    });
    return { type: 'FeatureCollection', features: features };
  }

  function needsWorldAnim() {
    return Boolean(
      (state.prefs.arcsEnabled && (state.routes.length || state.pulses.length)) ||
      (state.focusedKey && currentQuality() !== 'ultra')
    );
  }

  function startAnimation() {
    if (!state.raf && state.map && !document.hidden && needsWorldAnim()) {
      state.raf = requestAnimationFrame(tick);
    }
  }

  function tick(ts) {
    state.raf = null;
    if (!state.map || document.hidden || !needsWorldAnim()) return;
    var hasArcs = Boolean(state.prefs.arcsEnabled && (state.routes.length || state.pulses.length));
    var frameBudget = (currentQuality() === 'ultra' || !hasArcs) ? 33 : ARC_FRAME_MS;
    if (ts - state.lastArcFrame < frameBudget) {
      state.raf = requestAnimationFrame(tick);
      return;
    }
    state.lastArcFrame = ts;
    var now = performance.now(), finished = [];
    if (hasArcs) {
      state.routes = state.routes.filter(function (r) {
        var t = routeTiming(r, now);
        var reached = Math.floor(t.head + 1e-6);
        while (r.pulsed < reached) {
          r.pulsed++;
          state.pulses.push({ coord: r.coords[r.pulsed], hex: r.hex, born: now });
        }
        if (t.done) { finished.push(r); return false; }
        return true;
      });
      if (finished.length) dropRoutes(finished);
      if (state.pulses.length > 0) {
        state.pulses = state.pulses.filter(function (p) { return (now - p.born) < PULSE_MS; });
      }
    }
    state.map.triggerRepaint();
    if (needsWorldAnim()) state.raf = requestAnimationFrame(tick);
  }

  // ---- Airborne 3D Line of Sight (LOS) + Fresnel SVG ---------------------
  function clearLos() {
    state.losStart = null;
    state.losResult = null;
    updateLosBox();
    markWorldDirty();
  }

  function computeLos(a, b) {
    var samples = 48;
    var elevA = groundElevation(a.coord) + 12;
    var elevB = groundElevation(b.coord) + 12;
    var distM = haversine(a.coord, b.coord);
    var effR = EARTH_R * (4 / 3);
    var maxObstructM = -9999;
    var hitCoord = null, hitElev = 0;
    var profile = [];

    for (var i = 0; i <= samples; i++) {
      var t = i / samples;
      var lng = a.coord[0] + (b.coord[0] - a.coord[0]) * t;
      var lat = a.coord[1] + (b.coord[1] - a.coord[1]) * t;
      var d1 = distM * t, d2 = distM * (1 - t);
      var bulge = (d1 * d2) / (2 * effR);
      var rayH = elevA + (elevB - elevA) * t;
      var terrRaw = groundElevation([lng, lat]);
      var terrH = terrRaw + bulge;
      var fresnelR = Math.sqrt((FREQ_LAMBDA * d1 * d2) / Math.max(1, distM));
      profile.push({ t: t, terr: terrH, ray: rayH, fresnel: fresnelR });
      if (i > 0 && i < samples) {
        var diff = terrH - rayH;
        if (diff > maxObstructM) {
          maxObstructM = diff;
          hitCoord = [lng, lat];
          hitElev = terrRaw;
        }
      }
    }

    state.losResult = {
      a: a, b: b,
      distKm: distM / 1000,
      clear: maxObstructM <= 0,
      maxObstructM: Math.round(maxObstructM),
      elevA: Math.round(elevA - 12),
      elevB: Math.round(elevB - 12),
      hitCoord: hitCoord,
      hitElev: hitElev,
      profile: profile
    };
    state.losStart = null;
    updateLosBox();
    markWorldDirty();
  }

  function buildLosSvg(profile, clear) {
    if (!profile || !profile.length) return '';
    var W = 230, H = 60, padY = 6;
    var minH = Infinity, maxH = -Infinity;
    profile.forEach(function (p) {
      if (p.terr < minH) minH = p.terr;
      if (p.terr > maxH) maxH = p.terr;
      if (p.ray + p.fresnel > maxH) maxH = p.ray + p.fresnel;
      if (p.ray - p.fresnel < minH) minH = p.ray - p.fresnel;
    });
    var span = Math.max(50, maxH - minH);
    var mapY = function (v) { return (H - padY) - ((v - minH) / span) * (H - 2 * padY); };

    var terrPts = profile.map(function (p) { return (p.t * W).toFixed(1) + ',' + mapY(p.terr).toFixed(1); });
    var terrArea = '0,' + H + ' ' + terrPts.join(' ') + ' ' + W + ',' + H;
    var rayPts = '0,' + mapY(profile[0].ray).toFixed(1) + ' ' + W + ',' + mapY(profile[profile.length - 1].ray).toFixed(1);
    var frLow = profile.map(function (p) { return (p.t * W).toFixed(1) + ',' + mapY(p.ray - p.fresnel).toFixed(1); }).join(' ');
    var stroke = clear ? '#22c55e' : '#ef4444';

    return '<svg class="cs3d-los-svg" viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="none">' +
      '<polygon points="' + terrArea + '" fill="rgba(139,92,246,0.28)" stroke="#a78bfa" stroke-width="1"/>' +
      '<polyline points="' + frLow + '" fill="none" stroke="rgba(56,189,248,0.65)" stroke-width="1" stroke-dasharray="3,2"/>' +
      '<polyline points="' + rayPts + '" fill="none" stroke="' + stroke + '" stroke-width="1.8"/>' +
    '</svg>';
  }

  function updateLosBox() {
    if (!state.dock) return;
    var box = state.dock.querySelector('[data-cs3d-los-box]');
    if (!box) return;
    box.className = 'cs3d-los-box';
    if (state.losStart) {
      box.classList.add('visible');
      box.innerHTML =
        '<div class="cs3d-los-head"><span>Sichtlinie ab ' + escHtml(state.losStart.name) + '</span>' +
        '<button type="button" class="cs3d-icon-btn" data-cs3d-los-clear>×</button></div>' +
        '<div>Klicke auf einen 2. Node auf der Karte…</div>';
    } else if (state.losResult) {
      var r = state.losResult;
      box.classList.add('visible', r.clear ? 'clear' : 'blocked');
      var status = r.clear
        ? 'Freie Sicht (+' + Math.abs(r.maxObstructM) + ' m)'
        : 'Blockiert (~' + r.maxObstructM + ' m Berg)';
      box.innerHTML =
        '<div class="cs3d-los-head"><span>' + escHtml(r.a.name) + ' ↔ ' + escHtml(r.b.name) + '</span>' +
        '<button type="button" class="cs3d-icon-btn" data-cs3d-los-clear>×</button></div>' +
        '<div><strong>' + r.distKm.toFixed(1) + ' km</strong> · ' + status + '</div>' +
        '<div style="opacity:.8;font-size:10px;">' + r.elevA + ' m ↔ ' + r.elevB + ' m · Blau = 1. Fresnel (869 MHz)</div>' +
        buildLosSvg(r.profile, r.clear);
    }
    var clr = box.querySelector('[data-cs3d-los-clear]');
    if (clr) clr.addEventListener('click', clearLos);
  }

  // ---- Airborne 3D Repeater Reach Links ----------------------------------
  function clearReach() {
    state.reachData = null;
    updateReachLabels();
    updateReachBox();
    markWorldDirty();
  }

  function updateReachLabels() {
    if (!state.map) return;
    var src = state.map.getSource('cs3d-reach-labels');
    if (src) {
      src.setData({
        type: 'FeatureCollection',
        features: state.reachData ? state.reachData.labelFeatures : []
      });
    }
  }

  function updateReachBox() {
    if (!state.dock) return;
    var box = state.dock.querySelector('[data-cs3d-reach-box]');
    if (!box) return;
    box.className = 'cs3d-los-box';
    if (!state.reachData) { box.innerHTML = ''; return; }
    var d = state.reachData;
    box.classList.add('visible', 'clear');
    box.innerHTML =
      '<div class="cs3d-los-head"><span>Reach: ' + escHtml(d.name) + '</span>' +
      '<button type="button" class="cs3d-icon-btn" data-cs3d-reach-clear>×</button></div>' +
      '<div><strong>' + d.total + ' 3D-Links</strong> (' + d.bidir + ' bidir.) · Max ' + d.maxKm.toFixed(1) + ' km</div>' +
      '<div style="opacity:.82;font-size:10px;">Geradlinig: Türkis = bidir · Orange = einseitig</div>';
    var clr = box.querySelector('[data-cs3d-reach-clear]');
    if (clr) clr.addEventListener('click', clearReach);
  }

  async function loadRepeaterReach(pubkey, name, originCoord) {
    if (!pubkey || !originCoord || !state.map) return;
    try {
      var res = await fetch('/api/nodes/' + encodeURIComponent(pubkey) + '/reach', { credentials: 'same-origin' });
      if (!res.ok) return;
      var data = await res.json();
      var links = Array.isArray(data && data.links) ? data.links : [];
      var links3d = [];
      var labelFeatures = [];
      var bidirCount = 0;
      var maxKm = 0;
      var elevA = cachedNodeElev(pubkey, originCoord);

      links.slice(0, 36).forEach(function (lk) {
        var c = coordinates(lk);
        if (!c) return;
        var bidir = Boolean(lk.bidir);
        if (bidir) bidirCount++;
        var distM = haversine(originCoord, c);
        var distKm = isFinite(lk.distance_km) ? Number(lk.distance_km) : (distM / 1000);
        if (distKm > maxKm) maxKm = distKm;
        var targetKey = lk.pubkey || '';
        links3d.push({
          a: originCoord,
          b: c,
          elevA: elevA,
          elevB: targetKey ? cachedNodeElev(targetKey, c) : groundElevation(c),
          distM: distM,
          bidir: bidir
        });
        if (bidir && labelFeatures.length < 16) {
          labelFeatures.push({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [(originCoord[0] + c[0]) / 2, (originCoord[1] + c[1]) / 2] },
            properties: { label: distKm.toFixed(1) + ' km' }
          });
        }
      });

      state.reachData = {
        key: pubkey,
        name: name || (data.node && data.node.name) || pubkey.slice(0, 10),
        total: links3d.length,
        bidir: bidirCount,
        maxKm: maxKm,
        links3d: links3d,
        labelFeatures: labelFeatures
      };
      if (!state.isFlying) {
        updateReachLabels();
        updateReachBox();
        if (state.tourActive) updateTourHud();
        markWorldDirty();
      }
    } catch (err) {
      console.warn('[corescope-3d] reach fetch failed', err);
    }
  }

  // ---- 360° Orbit & Carinthia Summit Tour --------------------------------
  function stopOrbit(fromUserInput) {
    if (!state.orbitActive && !state.orbitRaf && !state.orbitTimer) return;
    state.orbitActive = false;
    state.orbitTarget = null;
    if (state.orbitRaf) { cancelAnimationFrame(state.orbitRaf); state.orbitRaf = null; }
    if (state.orbitTimer) { clearTimeout(state.orbitTimer); state.orbitTimer = null; }
    if (!fromUserInput && state.map && !state.isFlying && typeof state.map.stop === 'function') {
      try { state.map.stop(); } catch (_) {}
    }
    updateOrbitButton();
  }

  // Native GPU-paced continuous orbit via linear easeTo() in 120-deg steps (<180 deg so MapLibre never normalizes 360->0!)
  function kickOrbitEase() {
    if (!state.orbitActive || !state.map || state.isFlying || document.hidden) return;
    var stepDeg = 120;
    var dur = Math.round((stepDeg / ORBIT_DEG_PER_SEC) * 1000);
    state.map.easeTo({
      bearing: state.map.getBearing() + stepDeg,
      duration: dur,
      essential: true,
      freezeElevation: true,
      easing: function (t) { return t; }
    });
    if (state.orbitTimer) clearTimeout(state.orbitTimer);
    state.orbitTimer = setTimeout(kickOrbitEase, dur - 60);
  }

  function startOrbit(startTs) {
    if (!state.map) return;
    if (state.flight && state.flight.active) stopFlight();
    state.orbitActive = true;
    kickOrbitEase();
    updateOrbitButton();
  }

  function updateOrbitButton() {
    if (!state.dock) return;
    var btn = state.dock.querySelector('[data-cs3d-orbit]');
    if (!btn) return;
    btn.classList.toggle('cs3d-btn-primary', state.orbitActive);
    btn.textContent = state.orbitActive ? 'Orbit: AN' : 'Orbit';
  }

  function stopTour() {
    if (!state.tourActive && !state.tourTimer) return;
    state.tourActive = false;
    if (state.tourTimer) { clearTimeout(state.tourTimer); state.tourTimer = null; }
    if (state.tourHud) state.tourHud.classList.remove('visible');
    updateTourButton();
  }

  function updateTourButton() {
    if (!state.dock) return;
    var btn = state.dock.querySelector('[data-cs3d-tour]');
    if (!btn) return;
    btn.classList.toggle('cs3d-btn-primary', state.tourActive);
    btn.textContent = state.tourActive ? 'Stop Tour' : 'Tour';
  }

  function updateTourHud() {
    if (!state.tourHud) return;
    if (!state.tourActive || !state.tourStops.length) {
      state.tourHud.classList.remove('visible');
      return;
    }
    var curIdx = (state.tourIdx - 1 + state.tourStops.length) % state.tourStops.length;
    var node = state.tourStops[curIdx];
    var c = coordinates(node);
    var elev = c ? Math.round(cachedNodeElev(nodeKey(node), c)) : 0;
    var linkTxt = (state.reachData && state.reachData.key === nodeKey(node))
      ? (' · ' + state.reachData.total + ' Links')
      : '';
    state.tourHud.classList.add('visible');
    var info = state.tourHud.querySelector('[data-cs3d-tour-info]');
    if (info) {
      info.innerHTML =
        '<span>🏔 ' + escHtml(node.name || nodeKey(node).slice(0, 10)) + '</span> ' +
        '<span class="cs3d-tour-meta">' +
          (elev > 0 ? (elev + ' m · ') : '') +
          'Stopp ' + (curIdx + 1) + '/' + state.tourStops.length + linkTxt +
        '</span>';
    }
  }

  function nextTourStop() {
    if (!state.tourActive || !state.tourStops.length || !state.map) return;
    if (state.tourTimer) { clearTimeout(state.tourTimer); state.tourTimer = null; }
    var node = state.tourStops[state.tourIdx % state.tourStops.length];
    state.tourIdx++;
    updateTourHud();
    flyToNode(node, true, function () {
      if (!state.tourActive) return;
      updateTourHud();
      state.tourTimer = setTimeout(nextTourStop, 7800);
    });
  }

  function startTour() {
    if (!state.map) return;
    if (state.flight && state.flight.active) stopFlight();
    var keywords = ['koralpe', 'petzen', 'dobratsch', 'gerlitzen', 'klippitz', 'magdalensberg', 'ulrichsberg', 'pölling'];
    var picks = [];
    keywords.forEach(function (kw) {
      state.nodes.forEach(function (n) {
        if (picks.indexOf(n) !== -1) return;
        if (String(n.role || '').toLowerCase() !== 'repeater') return;
        if (String(n.name || '').toLowerCase().indexOf(kw) !== -1 && coordinates(n)) picks.push(n);
      });
    });
    if (picks.length < 3) {
      state.nodes.forEach(function (n) {
        if (picks.length < 6 && String(n.role || '').toLowerCase() === 'repeater' && coordinates(n) && picks.indexOf(n) === -1) {
          picks.push(n);
        }
      });
    }
    if (!picks.length) return;
    state.tourStops = picks;
    state.tourIdx = 0;
    state.tourActive = true;
    // Pre-warm high-res z=12 DEM & basemap tiles around every tour summit so arrivals never pop!
    picks.forEach(function (stopNode, i) {
      var sc = coordinates(stopNode);
      if (sc) setTimeout(function () { if (state.active) prewarmPointTiles(sc, state.prefs.basemap); }, i * 220);
    });
    updateTourButton();
    nextTourStop();
  }

  // ---- Playable 3D Paper-Plane ("Paket-Flug") & WASD Drone ---------------
  function startFlight() {
    if (!state.map) return;
    stopOrbit();
    stopTour();
    if (state.popup) { state.popup.remove(); state.popup = null; }

    var c = state.map.getCenter();
    var gElev = groundElevation([c.lng, c.lat]);
    state.flight = {
      active: true,
      lng: c.lng,
      lat: c.lat,
      alt: Math.max(gElev + 450, 1400),
      heading: state.map.getBearing(),
      speed: 220, // m/s (~790 km/h arcade speed for fun Carinthia cruising)
      pitch: 0,
      bank: 0,
      trail: [],
      raf: null,
      lastTs: 0,
      hudTick: 0
    };

    if (state.flightHud) state.flightHud.classList.add('visible');
    if (state.flightPad) state.flightPad.classList.add('visible');
    if (isMobileViewport()) {
      state.prefs.collapsed = true;
      updateDockUi();
    }
    updateFlightButton();
    state.flight.raf = requestAnimationFrame(flightStep);
  }

  function stopFlight() {
    if (!state.flight) return;
    state.flight.active = false;
    if (state.flight.raf) cancelAnimationFrame(state.flight.raf);
    state.flight = null;
    if (state.flightHud) state.flightHud.classList.remove('visible');
    if (state.flightPad) state.flightPad.classList.remove('visible');
    updateFlightButton();
    if (state.map) state.map.triggerRepaint();
  }

  function updateFlightButton() {
    if (!state.dock) return;
    var btn = state.dock.querySelector('[data-cs3d-fly]');
    if (!btn) return;
    var on = Boolean(state.flight && state.flight.active);
    btn.classList.toggle('cs3d-btn-primary', on);
    btn.textContent = on ? 'Landen' : 'Papierflieger';
  }

  function findNearestRepeater(lng, lat) {
    var bestName = '', bestKm = Infinity;
    state.nodes.forEach(function (n) {
      if (String(n.role || '').toLowerCase() !== 'repeater') return;
      var c = coordinates(n);
      if (!c) return;
      var d = haversine([lng, lat], c) / 1000;
      if (d < bestKm) { bestKm = d; bestName = n.name || nodeKey(n).slice(0, 8); }
    });
    return bestName ? (bestName + ' (' + bestKm.toFixed(1) + ' km)') : '--';
  }

  function flightStep(ts) {
    var fl = state.flight;
    if (!fl || !fl.active || !state.map) return;
    fl.raf = null;
    if (document.hidden) { fl.lastTs = 0; fl.raf = requestAnimationFrame(flightStep); return; }
    if (!fl.lastTs) fl.lastTs = ts;
    var dt = Math.min(0.08, (ts - fl.lastTs) / 1000);
    fl.lastTs = ts;

    var k = state.keys;
    var turnInput = (k.d || k.arrowright ? 1 : 0) - (k.a || k.arrowleft ? 1 : 0);
    var climbInput = (k.w || k.arrowup || k.r ? 1 : 0) - (k.s || k.arrowdown || k.f ? 1 : 0);
    var throttle = (k.shift ? 1 : 0) - (k[' '] ? 1 : 0);

    fl.speed = Math.max(95, Math.min(540, fl.speed + throttle * 200 * dt));
    fl.heading = (fl.heading + turnInput * 62 * dt + 360) % 360;
    // Smooth banking & pitch feel
    var targetBank = turnInput * 32;
    fl.bank += (targetBank - fl.bank) * Math.min(1, dt * 8);
    var targetPitch = climbInput * 22;
    fl.pitch += (targetPitch - fl.pitch) * Math.min(1, dt * 7);

    var rad = fl.heading * Math.PI / 180;
    var dist = fl.speed * dt;
    var dLat = (dist * Math.cos(rad)) / 111320;
    var dLng = (dist * Math.sin(rad)) / (111320 * Math.max(0.2, Math.cos(fl.lat * Math.PI / 180)));
    fl.lat += dLat;
    fl.lng += dLng;

    var gElev = groundElevation([fl.lng, fl.lat]);
    fl.alt = Math.max(gElev + 90, Math.min(5500, fl.alt + climbInput * 250 * dt));

    fl.trail.push([fl.lng, fl.lat, fl.alt]);
    if (fl.trail.length > 28) fl.trail.shift();

    // Smooth altitude-adaptive 3rd-person chase camera behind the paper plane
    var altRatio = Math.max(0, Math.min(1, (fl.alt - 800) / 3600));
    var camBack = 0.0075 + altRatio * 0.0055;
    var camZoom = 13.15 - altRatio * 1.0;
    var camLat = fl.lat - Math.cos(rad) * camBack;
    var camLng = fl.lng - Math.sin(rad) * (camBack / Math.max(0.2, Math.cos(fl.lat * Math.PI / 180)));
    state.map.jumpTo({
      center: [camLng, camLat],
      bearing: fl.heading,
      pitch: 71 - altRatio * 6,
      zoom: camZoom
    });
    state.map.triggerRepaint();

    fl.hudTick++;
    if (state.flightHud && fl.hudTick % 6 === 0) {
      var agl = Math.max(0, Math.round(fl.alt - gElev));
      var kmh = Math.round(fl.speed * 3.6);
      state.flightHud.innerHTML =
        '<span>✈ ' + Math.round(fl.alt) + ' m</span>' +
        '<span class="cs3d-hud-sep">|</span>' +
        '<span>AGL ' + agl + ' m</span>' +
        '<span class="cs3d-hud-sep">|</span>' +
        '<span>' + kmh + ' km/h</span>' +
        '<span class="cs3d-hud-sep">|</span>' +
        '<span>' + escHtml(findNearestRepeater(fl.lng, fl.lat)) + '</span>';
    }

    fl.raf = requestAnimationFrame(flightStep);
  }

  // Normal WASD Drone Camera loop (when not in Paper-Plane mode)
  function wasdStep(ts) {
    state.wasdRaf = null;
    if (!state.active || !state.map || (state.flight && state.flight.active)) return;
    var k = state.keys;
    var any = k.w || k.a || k.s || k.d || k.q || k.e || k.r || k.f;
    if (!any) { state.wasdLastTs = 0; return; }
    if (!state.wasdLastTs) state.wasdLastTs = ts;
    var dt = Math.min(0.08, (ts - state.wasdLastTs) / 1000);
    state.wasdLastTs = ts;

    var bearing = state.map.getBearing();
    var rad = bearing * Math.PI / 180;
    var step = 0.015 * Math.pow(2, 10 - state.map.getZoom()) * dt * 12;
    var fwd = (k.w ? 1 : 0) - (k.s ? 1 : 0);
    var strafe = (k.d ? 1 : 0) - (k.a ? 1 : 0);
    var rot = (k.e ? 1 : 0) - (k.q ? 1 : 0);
    var tilt = (k.r ? 1 : 0) - (k.f ? 1 : 0);

    var c = state.map.getCenter();
    var dLat = (fwd * Math.cos(rad) - strafe * Math.sin(rad)) * step;
    var dLng = (fwd * Math.sin(rad) + strafe * Math.cos(rad)) * step / Math.max(0.2, Math.cos(c.lat * Math.PI / 180));
    state.map.jumpTo({
      center: [c.lng + dLng, c.lat + dLat],
      bearing: bearing + rot * 60 * dt,
      pitch: Math.max(0, Math.min(85, state.map.getPitch() + tilt * 35 * dt))
    });
    state.wasdRaf = requestAnimationFrame(wasdStep);
  }

  function onKeyDown(e) {
    if (!state.active) return;
    var tag = e.target && e.target.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    var key = String(e.key || '').toLowerCase();
    if (key === 'escape') {
      if (state.tvActive) stopTvMode();
      else if (state.flight && state.flight.active) stopFlight();
      else { stopGlide(true); stopTour(); stopOrbit(); }
      return;
    }
    if (['w', 'a', 's', 'd', 'q', 'e', 'r', 'f', ' ', 'shift', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].indexOf(key) !== -1) {
      state.keys[key] = true;
      if (!state.flight || !state.flight.active) {
        stopGlide(true);
        stopOrbit();
        stopTour();
        if (!state.wasdRaf) state.wasdRaf = requestAnimationFrame(wasdStep);
      }
      if (key === ' ' || key.indexOf('arrow') === 0) e.preventDefault();
    }
  }

  function onKeyUp(e) {
    var key = String(e.key || '').toLowerCase();
    if (state.keys[key]) delete state.keys[key];
  }

  // ---- Nodes, Health & Lighting ------------------------------------------
  function featureCollection() {
    var features = [];
    state.nodes.forEach(function (node) {
      var coord = coordinates(node);
      if (!coord) return;
      var role = String(node.role || 'unknown').toLowerCase();
      if (!matchesRole(role)) return;
      var key = nodeKey(node);
      var offSchema = isOffSchemaNode(role, node.name, coord);
      var dispName = String(node.name || key.slice(0, 10));
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coord },
        properties: {
          key: key,
          name: (offSchema ? '⚠ ' : '') + dispName,
          rawName: dispName,
          role: role,
          offSchema: offSchema,
          color: nodeBeaconColor(role, key, node.name, coord)
        }
      });
    });
    return { type: 'FeatureCollection', features: features };
  }

  function updateTopbar() {
    if (!state.topbarEl) return;
    var cached = false;
    try { cached = localStorage.getItem(PRELOAD_KEY) === '1'; } catch (_) {}
    var meta = state.topbarEl.querySelector('[data-cs3d-top-meta]');
    if (meta) {
      meta.textContent = state.nodes.size + ' Nodes' + (cached ? ' · Cache ✓' : '');
    }
  }

  function updateSource() {
    if (!state.map || !state.map.getSource('cs3d-nodes')) return;
    state.map.getSource('cs3d-nodes').setData(featureCollection());
    updateTopbar();
    updateSchemaStats();
    markWorldDirty();
  }

  async function refreshHealth() {
    try {
      var res = await fetch('/api/health/repeaters', { credentials: 'same-origin' });
      if (!res.ok) return;
      var body = await res.json();
      var list = Array.isArray(body) ? body : (body.repeaters || []);
      list.forEach(function (row) {
        if (row && row.pubkey) state.health.set(String(row.pubkey).toLowerCase(), row);
      });
      updateSource();
    } catch (_) {}
  }

  async function refreshNodes() {
    try {
      var response = await fetch('/api/nodes?limit=' + encodeURIComponent(NODE_LIMIT), { credentials: 'same-origin' });
      if (!response.ok) throw new Error('nodes request failed: ' + response.status);
      var body = await response.json();
      var nodes = Array.isArray(body) ? body : (body.nodes || []);
      nodes.forEach(function (node) {
        var key = nodeKey(node);
        if (key && coordinates(node)) state.nodes.set(key, node);
      });
      updateSource();
    } catch (error) {
      console.warn('[corescope-3d] node refresh failed', error);
    }
  }

  function extractAdverts(value, found) {
    if (!value || typeof value !== 'object') return;
    if (Array.isArray(value)) { value.forEach(function (item) { extractAdverts(item, found); }); return; }
    var decoded = value.decoded || value;
    var payload = decoded.payload || (decoded.decoded && decoded.decoded.payload);
    var header = decoded.header || (decoded.decoded && decoded.decoded.header) || {};
    if (payload && (header.payloadTypeName === 'ADVERT' || payload.pubKey) && coordinates(payload)) found.push(payload);
    Object.keys(value).forEach(function (key) {
      if (key !== 'decoded' && key !== 'payload' && typeof value[key] === 'object') extractAdverts(value[key], found);
    });
  }

  function connectLiveFeed() {
    if (typeof window.onWS !== 'function') return;
    state.wsHandler = function (message) {
      if (!message || message.type !== 'packet') return;
      if ((state.page === 'live' || state.page === '3d') && state.map) {
        try { addRoute(message.data); } catch (_) {}
      }
      var adverts = [];
      extractAdverts(message.data, adverts);
      adverts.forEach(function (advert) {
        var key = nodeKey(advert);
        if (!key) return;
        state.nodes.set(key, {
          public_key: key,
          name: advert.name || key.slice(0, 10),
          role: advert.role || 'unknown',
          lat: advert.lat,
          lon: advert.lon
        });
      });
      if (adverts.length) updateSource();
    };
    window.onWS(state.wsHandler);
  }

  function disconnectLiveFeed() {
    if (state.wsHandler && typeof window.offWS === 'function') window.offWS(state.wsHandler);
    state.wsHandler = null;
  }

  function applyMood() {
    if (!state.map) return;
    if (currentQuality() === 'ultra') return; // Skip sky/fog shader on Ultra-Perf for max tablet FPS
    var m = MOODS[state.prefs.mood] || MOODS.neon;
    if (typeof state.map.setSky === 'function') {
      try {
        state.map.setSky({
          'sky-color': m.sky,
          'sky-horizon-blend': m.skyBlend,
          'horizon-color': m.horizon,
          'horizon-fog-blend': m.fogBlend,
          'fog-color': m.fog,
          'fog-ground-blend': m.groundBlend
        });
      } catch (_) {}
    }
    if (state.map.getLayer('cs3d-hillshade')) {
      try { state.map.setPaintProperty('cs3d-hillshade', 'hillshade-exaggeration', m.hillshade); } catch (_) {}
    }
  }

  function applyExaggeration() {
    if (!state.map || !state.terrainEnabled) return;
    try {
      state.map.setTerrain({ source: 'cs3d-terrain', exaggeration: state.prefs.exaggeration });
      state.map.triggerRepaint();
    } catch (_) {}
  }

  function applyLabelsVisibility() {
    if (!state.map || !state.map.getLayer('cs3d-node-labels')) return;
    state.map.setLayoutProperty('cs3d-node-labels', 'visibility', state.prefs.labelsEnabled ? 'visible' : 'none');
  }

  function stopGlide(restoreClamp, fromUserInput) {
    var wasFlying = state.isFlying;
    state.flyToken++;
    state.isFlying = false;
    if (state.glideRaf) { cancelAnimationFrame(state.glideRaf); state.glideRaf = null; }
    if (state.glideTimer) { clearTimeout(state.glideTimer); state.glideTimer = null; }
    if (restoreClamp && state.map) {
      // NEVER call map.stop() during mousedown/wheel/dragstart — it cancels MapLibre's own drag/zoom gesture!
      if (wasFlying && !fromUserInput && typeof state.map.stop === 'function') {
        try { state.map.stop(); } catch (_) {}
      }
      if (typeof state.map.setCenterClampedToGround === 'function') {
        try { state.map.setCenterClampedToGround(true); } catch (_) {}
      }
    }
  }

  // Native GPU-paced MapLibre easeTo() glide: ZERO per-frame moveend/symbol-layout/tile thrashing + centerClampedToGround=false (zero terrain bumps!)
  function glideTo(targetLng, targetLat, targetZoom, targetPitch, targetBearing, durationMs, onDone, keepRotating, targetElevRaw) {
    if (!state.map) return;
    stopGlide(false);
    var myToken = state.flyToken;
    state.isFlying = true;

    // Crucial in MapLibre GL JS: disable ground-clamping so elevation stays smooth instead of snapping to valleys/ridges!
    if (typeof state.map.setCenterClampedToGround === 'function') {
      try { state.map.setCenterClampedToGround(false); } catch (_) {}
    }

    var ex = currentEx();
    var curCenter = state.map.getCenter();
    var startZoom = state.map.getZoom();
    var startBearing = state.map.getBearing();
    var dur = Math.max(400, durationMs || 2600);
    var rotRate = (typeof keepRotating === 'number')
      ? keepRotating
      : (keepRotating ? ORBIT_DEG_PER_SEC : 0);
    var endBearing = rotRate
      ? (startBearing + rotRate * (dur / 1000))
      : targetBearing;

    var endElev = (isFinite(targetElevRaw) && targetElevRaw > 0)
      ? (targetElevRaw * ex)
      : (groundElevation([targetLng, targetLat]) * ex);

    var jumpKm = haversine([curCenter.lng, curCenter.lat], [targetLng, targetLat]) / 1000;
    // High-arc parabolic flight when jumping > 12 km between zoomed-in targets so we fly over low-zoom tiles instead of skimming through unloaded z12 tiles!
    var useHighArc = (jumpKm > 12 && Math.min(startZoom, targetZoom) > 9.4 && dur >= 1600);

    var finished = false;
    var startedAt = performance.now();
    function finish(fromTimer) {
      if (finished || myToken !== state.flyToken) return;
      // Guard against any stale moveend fired while previous easeTo was being replaced!
      if (!fromTimer && (performance.now() - startedAt) < Math.min(250, dur * 0.35)) return;
      finished = true;
      if (state.glideTimer) { clearTimeout(state.glideTimer); state.glideTimer = null; }
      if (state.map && state._glideMoveEnd) {
        try { state.map.off('moveend', state._glideMoveEnd); } catch (_) {}
        state._glideMoveEnd = null;
      }
      state.isFlying = false;
      if (typeof onDone === 'function') onDone(performance.now());
    }

    if (state.map && state._glideMoveEnd) {
      try { state.map.off('moveend', state._glideMoveEnd); } catch (_) {}
      state._glideMoveEnd = null;
    }

    if (useHighArc) {
      var leg1Dur = Math.round(dur * 0.48);
      var leg2Dur = Math.max(400, dur - leg1Dur);
      var apexDrop = Math.min(3.6, 1.3 + Math.log(Math.max(1.2, jumpKm / 10)) * 0.85);
      var apexZoom = Math.max(6.8, Math.min(startZoom, targetZoom) - apexDrop);
      var apexPitch = Math.min(targetPitch, 44);
      var midLng = (curCenter.lng + targetLng) * 0.5;
      var midLat = (curCenter.lat + targetLat) * 0.5;
      var midBearing = rotRate
        ? (startBearing + rotRate * (leg1Dur / 1000))
        : (startBearing + (targetBearing - startBearing) * 0.5);

      // Leg 1: Smooth easeInSine climb to overview apex (no pause at apex!)
      state.map.easeTo({
        center: [midLng, midLat],
        zoom: apexZoom,
        pitch: apexPitch,
        bearing: midBearing,
        duration: leg1Dur,
        essential: true,
        freezeElevation: true,
        easing: function (t) { return 1 - Math.cos((t * Math.PI) / 2); }
      });

      state.glideTimer = setTimeout(function () {
        if (finished || myToken !== state.flyToken || !state.map) return;
        // Leg 2: Seamless easeOutSine descent straight onto target repeater
        var leg2Opts = {
          center: [targetLng, targetLat],
          zoom: targetZoom,
          pitch: targetPitch,
          bearing: endBearing,
          duration: leg2Dur,
          essential: true,
          freezeElevation: true,
          easing: function (t) { return Math.sin((t * Math.PI) / 2); }
        };
        if (isFinite(endElev) && endElev > 0) leg2Opts.elevation = endElev;
        startedAt = performance.now();
        state.map.easeTo(leg2Opts);
        state._glideMoveEnd = function () { finish(false); };
        state.map.on('moveend', state._glideMoveEnd);
        state.glideTimer = setTimeout(function () { finish(true); }, leg2Dur + 240);
      }, Math.max(200, leg1Dur - 35));
      return;
    }

    var opts = {
      center: [targetLng, targetLat],
      zoom: targetZoom,
      pitch: targetPitch,
      bearing: endBearing,
      duration: dur,
      essential: true,
      freezeElevation: true,
      easing: function (t) {
        // Smooth cosine ease-in-out -> keeps continuous rotation fluid without quintic braking/jerking!
        return 0.5 - 0.5 * Math.cos(Math.PI * t);
      }
    };
    if (isFinite(endElev) && endElev > 0) opts.elevation = endElev;

    // CRITICAL: start easeTo() FIRST so replacing a running sweep doesn't fire our moveend listener prematurely!
    state.map.easeTo(opts);
    state._glideMoveEnd = function () { finish(false); };
    state.map.on('moveend', state._glideMoveEnd);
    state.glideTimer = setTimeout(function () { finish(true); }, dur + 220);
  }

  function flyToNode(node, fromTour, onArrived) {
    var coord = coordinates(node);
    if (!coord || !state.map) return;
    if (!fromTour) stopTour();
    stopOrbit();
    if (state.flight && state.flight.active) stopFlight();

    prewarmPointTiles(coord, state.prefs.basemap);

    var key = nodeKey(node);
    state.focusedKey = key || null;
    markWorldDirty();
    startAnimation();
    clearReach();

    var cur = state.map.getCenter();
    var distKm = haversine([cur.lng, cur.lat], coord) / 1000;
    var duration = fromTour
      ? Math.max(3000, Math.min(5000, Math.round(2400 + distKm * 44)))
      : Math.max(1800, Math.min(3400, Math.round(1400 + distKm * 32)));
    var targetZoom = fromTour ? 12.75 : Math.max(Math.min(state.map.getZoom(), 13.4), 12.65);
    var targetPitch = 74;
    var targetElevRaw = cachedNodeElev(key, coord);

    glideTo(coord[0], coord[1], targetZoom, targetPitch, state.map.getBearing(), duration, function (endTs) {
      if (!state.active || !state.map) return;
      if (state.flight && state.flight.active) return;
      startOrbit(endTs);
      // Apply deferred Reach links & VBO rebuild smoothly 120ms AFTER touchdown so landing is 100% stutter-free
      setTimeout(function () {
        if (!state.active || state.isFlying) return;
        updateReachLabels();
        updateReachBox();
        if (state.tourActive) updateTourHud();
        markWorldDirty();
      }, 120);
      setTimeout(function () { if (state.active && !state.isFlying) refreshElevCache(true); }, 450);
      if (typeof onArrived === 'function') onArrived();
    }, ORBIT_DEG_PER_SEC, targetElevRaw);
  }

  // ---- Interactive MeshCore Explainer Demo (0-Hop / 1-Hop / Multi-Hop / Flood vs Direct)
  function clearDemoTimers() {
    state.demoTimers.forEach(function (id) { clearTimeout(id); });
    state.demoTimers = [];
  }

  function addDemoArc(coords, hex, holdMs) {
    if (!state.map || !coords || coords.length < 2) return;
    var route = {
      coords: coords,
      hex: hex,
      rgb: hexRgb(hex),
      born: performance.now(),
      pulsed: -1,
      key: 'demo-' + Math.random()
    };
    buildArcGeometry(route);
    state.routes.push(route);
    var prevArcs = state.prefs.arcsEnabled;
    state.prefs.arcsEnabled = true;
    startAnimation();
    if (!prevArcs) {
      state.demoTimers.push(setTimeout(function () { state.prefs.arcsEnabled = prevArcs; }, holdMs || 5000));
    }
  }

  function findDemoPoint(keyword, fallbackName, fallbackCoord, fallbackElev) {
    var hit = null;
    state.nodes.forEach(function (n) {
      if (hit) return;
      var c = coordinates(n);
      if (!c) return;
      if (String(n.name || '').toLowerCase().indexOf(keyword) !== -1) {
        hit = { name: n.name, coord: c, elev: cachedNodeElev(nodeKey(n), c) || fallbackElev };
      }
    });
    return hit || { name: fallbackName, coord: fallbackCoord, elev: fallbackElev };
  }

  function setDemoStory(html, cls) {
    if (!state.demoCard) return;
    var el = state.demoCard.querySelector('[data-cs3d-demo-story]');
    if (!el) return;
    el.className = 'cs3d-demo-story' + (cls ? (' ' + cls) : '');
    el.innerHTML = html;
  }

  function updateDemoButtons() {
    if (state.dock) {
      var btn = state.dock.querySelector('[data-cs3d-demo]');
      if (btn) {
        btn.classList.toggle('cs3d-btn-primary', state.demoActive);
        btn.textContent = state.demoActive ? 'Demo: AN' : 'Mesh Demo';
      }
    }
    if (state.demoCard) {
      state.demoCard.classList.toggle('visible', state.demoActive);
      state.demoCard.querySelectorAll('[data-cs3d-demo-mode]').forEach(function (b) {
        b.classList.toggle('active', b.getAttribute('data-cs3d-demo-mode') === state.demoMode);
      });
    }
  }

  function stopDemo() {
    clearDemoTimers();
    state.demoActive = false;
    state.demoBeams = [];
    markWorldDirty();
    updateDemoButtons();
  }

  function runDemoScenario(mode) {
    if (!state.map) return;
    clearDemoTimers();
    stopTour();
    stopOrbit();
    if (state.flight && state.flight.active) stopFlight();
    clearReach();
    clearLos();

    state.demoActive = true;
    state.demoMode = mode || state.demoMode || '1hop';
    state.demoBeams = [];
    markWorldDirty();
    updateDemoButtons();

    // Real Carinthian landmarks (auto-matched to live nodes or clean fallbacks)
    var klagenfurt = { name: 'Klagenfurt (Sender)', coord: [14.305, 46.624], elev: 446 };
    var poertschach = { name: 'Pörtschach (Ziel)', coord: [14.142, 46.635], elev: 455 };
    var wolfsberg = { name: 'Wolfsberg (Sender)', coord: [14.843, 46.840], elev: 463 };
    var villach = { name: 'Villach (Ziel)', coord: [13.846, 46.611], elev: 501 };
    var spittal = { name: 'Spittal (Ziel)', coord: [13.495, 46.798], elev: 560 };

    var koralpe = findDemoPoint('koralpe', 'AT-WO-Koralpe', [14.968, 46.796], 2070);
    var gerlitzen = findDemoPoint('gerlitzen', 'AT-VI-Gerlitzen', [13.914, 46.693], 1909);
    var dobratsch = findDemoPoint('dobratsch', 'AT-VI-Dobratsch', [13.671, 46.603], 2166);
    var magdalensberg = findDemoPoint('magdalensberg', 'AT-K-Magdalensberg', [14.427, 46.727], 1059);

    function schedule(ms, fn) {
      state.demoTimers.push(setTimeout(function () { if (state.demoActive) fn(); }, ms));
    }

    if (state.demoMode === '0hop') {
      glideTo(14.22, 46.63, 11.4, 68, -15, 1600, function () { startOrbit(); }, false);
      setDemoStory('<strong>0 Hops (Direktverbindung):</strong> Sender und Empfänger im selben Tal haben freie Sicht – kein Repeater nötig.');
      schedule(1200, function () {
        state.demoBeams = [{ a: klagenfurt.coord, b: poertschach.coord, elevA: klagenfurt.elev, elevB: poertschach.elev, colorRgb: [0.13, 0.94, 0.45, 0.95], widthMul: 1.3 }];
        markWorldDirty();
        addPulse(klagenfurt.coord, '#22c55e');
        addDemoArc([klagenfurt.coord, poertschach.coord], '#22c55e');
        setDemoStory('📡 <strong>Nachricht gesendet</strong> (869,618 MHz LoRa) → fliegt direkt über den Wörthersee zum Ziel!', 'ok');
      });
      schedule(2600, function () {
        addPulse(poertschach.coord, '#22c55e');
        addDemoArc([poertschach.coord, klagenfurt.coord], '#38bdf8');
        setDemoStory('✅ <strong>Empfangen & ACK zurück!</strong> Direkte Reichweite ohne Umweg.', 'ok');
      });
    } else if (state.demoMode === '1hop') {
      glideTo(14.62, 46.74, 10.6, 70, -25, 1800, function () { startOrbit(); }, false);
      setDemoStory('<strong>1 Hop über Berg-Repeater:</strong> Wolfsberg will nach Klagenfurt funken – dazwischen liegt die Saualpe!');
      schedule(1300, function () {
        state.demoBeams = [{ a: wolfsberg.coord, b: klagenfurt.coord, elevA: wolfsberg.elev, elevB: klagenfurt.elev, colorRgb: [0.98, 0.22, 0.22, 0.92], widthMul: 1.2 }];
        markWorldDirty();
        addPulse(wolfsberg.coord, '#ef4444');
        setDemoStory('❌ <strong>Direktstrahl blockiert!</strong> Funkwellen auf 869 MHz kommen nicht durch den Berg.', 'blocked');
      });
      schedule(3400, function () {
        state.demoBeams = [
          { a: wolfsberg.coord, b: koralpe.coord, elevA: wolfsberg.elev, elevB: koralpe.elev, colorRgb: [0.13, 0.83, 0.93, 0.95], widthMul: 1.35 }
        ];
        markWorldDirty();
        addDemoArc([wolfsberg.coord, koralpe.coord], '#22d3ee');
        setDemoStory('📡 <strong>Hop 1:</strong> Das Paket fliegt hoch zum Gipfel-Repeater <strong>' + escHtml(koralpe.name) + '</strong> (~2.070 m)…');
      });
      schedule(5000, function () {
        addPulse(koralpe.coord, '#22d3ee');
        state.demoBeams.push({ a: koralpe.coord, b: klagenfurt.coord, elevA: koralpe.elev, elevB: klagenfurt.elev, colorRgb: [0.13, 0.94, 0.45, 0.95], widthMul: 1.35 });
        markWorldDirty();
        addDemoArc([koralpe.coord, klagenfurt.coord], '#22c55e');
        setDemoStory('✅ <strong>Repeater leitet weiter!</strong> Von der Koralpe aus besteht freie Sicht hinunter nach Klagenfurt.', 'ok');
      });
      schedule(6400, function () {
        addPulse(klagenfurt.coord, '#22c55e');
      });
    } else if (state.demoMode === 'multihop') {
      glideTo(14.20, 46.72, 9.7, 68, -12, 1800, function () { startOrbit(); }, false);
      setDemoStory('<strong>Multi-Hop quer durch Kärnten:</strong> Von Wolfsberg im Osten bis Spittal im Westen – über 3 Berg-Repeater!');
      var chain = [wolfsberg, koralpe, gerlitzen, dobratsch, spittal];
      var colors = ['#22d3ee', '#38bdf8', '#a855f7', '#22c55e'];
      chain.slice(0, -1).forEach(function (from, idx) {
        var to = chain[idx + 1];
        schedule(1300 + idx * 1700, function () {
          state.demoBeams.push({
            a: from.coord, b: to.coord,
            elevA: from.elev, elevB: to.elev,
            colorRgb: hexRgb(colors[idx]).concat([0.95]),
            widthMul: 1.3
          });
          markWorldDirty();
          addPulse(from.coord, colors[idx]);
          addDemoArc([from.coord, to.coord], colors[idx]);
          if (idx < chain.length - 2) {
            setDemoStory('📡 <strong>Hop ' + (idx + 1) + '/' + (chain.length - 2) + ':</strong> ' + escHtml(from.name) + ' → <strong>' + escHtml(to.name) + '</strong>');
          } else {
            setDemoStory('✅ <strong>Ziel erreicht (' + (chain.length - 2) + ' Hops)!</strong> Über 115 km quer durch Kärnten – komplett ohne Internet oder Mobilfunk.', 'ok');
          }
        });
      });
      schedule(1300 + (chain.length - 1) * 1700, function () { addPulse(spittal.coord, '#22c55e'); });
    } else if (state.demoMode === 'flood') {
      glideTo(14.22, 46.69, 9.9, 68, -10, 1800, function () { startOrbit(); }, false);
      setDemoStory('<strong>Flood vs. Direct-Route:</strong> So lernt MeshCore automatisch den besten Weg ohne Funk-Spam!');
      schedule(1300, function () {
        var hubs = [koralpe, magdalensberg, gerlitzen, dobratsch];
        state.demoBeams = hubs.map(function (h) {
          return { a: wolfsberg.coord, b: h.coord, elevA: wolfsberg.elev, elevB: h.elev, colorRgb: [0.96, 0.62, 0.04, 0.78], widthMul: 1.0 };
        });
        markWorldDirty();
        addPulse(wolfsberg.coord, '#f59e0b');
        hubs.forEach(function (h) { addDemoArc([wolfsberg.coord, h.coord], '#f59e0b'); });
        setDemoStory('🌊 <strong>1. Flood (Pfadsuche):</strong> Die erste Nachricht breitet sich an alle erreichbaren Gipfel aus, bis Villach sie hört…');
      });
      schedule(3200, function () {
        addPulse(gerlitzen.coord, '#f59e0b');
        addDemoArc([gerlitzen.coord, villach.coord], '#f59e0b');
      });
      schedule(4600, function () {
        addPulse(villach.coord, '#22c55e');
        state.demoBeams = [
          { a: villach.coord, b: gerlitzen.coord, elevA: villach.elev, elevB: gerlitzen.elev, colorRgb: [0.13, 0.94, 0.45, 0.98], widthMul: 1.45 },
          { a: gerlitzen.coord, b: wolfsberg.coord, elevA: gerlitzen.elev, elevB: wolfsberg.elev, colorRgb: [0.13, 0.94, 0.45, 0.98], widthMul: 1.45 }
        ];
        markWorldDirty();
        addDemoArc([villach.coord, gerlitzen.coord, wolfsberg.coord], '#22c55e');
        setDemoStory('⚡ <strong>2. Direct-Route gelernt!</strong> Antwort & alle weiteren Nachrichten fliegen nur noch über diesen direkten Pfad – kein unnötiges Flooden!', 'ok');
      });
    }
  }

  function bindNodeInteractions() {
    if (!state.map) return;
    state.map.on('mouseenter', 'cs3d-node-hitbox', function () {
      state.map.getCanvas().style.cursor = 'pointer';
    });
    state.map.on('mouseleave', 'cs3d-node-hitbox', function () {
      state.map.getCanvas().style.cursor = '';
    });
    state.map.on('click', 'cs3d-node-hitbox', function (e) {
      var feat = e.features && e.features[0];
      if (!feat || !feat.properties) return;
      var props = feat.properties;
      var coord = feat.geometry && feat.geometry.coordinates;
      if (!coord) return;

      if (state.losStart && state.losStart.key !== props.key) {
        computeLos(state.losStart, { key: props.key, name: props.name, coord: coord });
        if (state.popup) state.popup.remove();
        return;
      }

      var elev = Math.round(groundElevation(coord));
      var roleColor = ROLE_COLORS[props.role] || '#8b5cf6';
      var shortKey = String(props.key || '').slice(0, 12);
      var h = getHealthFor(props.key);
      var healthHtml = '';
      if (h) {
        var parts = [];
        if (h.batt_mv) parts.push(h.batt_mv + ' mV' + (h.batt_pct != null ? (' (' + Math.round(h.batt_pct) + '%)') : ''));
        if (h.temp_c != null) parts.push(Number(h.temp_c).toFixed(1) + ' °C');
        if (h.noise_floor != null) parts.push('NF ' + h.noise_floor + ' dBm');
        if (parts.length) {
          healthHtml = '<div class="cs3d-pop-health">⚡ ' + escHtml(parts.join(' · ')) + '</div>';
        }
      }
      var healthBtn = props.role === 'repeater'
        ? '<a class="cs3d-pop-link" href="#/health/' + encodeURIComponent(props.key) + '">Health →</a>'
        : '';
      var reachBtn = props.role === 'repeater'
        ? '<button type="button" class="cs3d-pop-link" data-cs3d-load-reach>Reach</button>'
        : '';

      var rawName = props.rawName || props.name;
      var offSchemaBadge = isOffSchemaNode(props.role, rawName, coord)
        ? '<a class="cs3d-schema-badge" href="' + SCHEMA_WIKI_URL + '" target="_blank" rel="noopener" title="Ortsfeste Knoten heißen AT-&lt;Bezirkskennzeichen&gt;-&lt;Name&gt; (z.B. AT-SP-Goldeck). Klick für Anleitung im Wiki.">⚠ Nicht im Bezirksschema: bitte Namen anpassen</a>'
        : '';

      var wrap = document.createElement('div');
      wrap.innerHTML =
        '<div class="cs3d-pop-title">' + escHtml(rawName) + '</div>' +
        offSchemaBadge +
        '<span class="cs3d-pop-badge" style="background:' + roleColor + '33;color:#fff;border:1px solid ' + roleColor + ';">' + escHtml(props.role) + '</span>' +
        '<div class="cs3d-pop-meta">' +
          escHtml(shortKey) + '…<br>' +
          Number(coord[1]).toFixed(4) + ', ' + Number(coord[0]).toFixed(4) +
          (elev > 0 ? (' · ~' + elev + ' m') : '') +
        '</div>' +
        healthHtml +
        '<div class="cs3d-pop-links">' +
          '<a class="cs3d-pop-link" href="#/nodes/' + encodeURIComponent(props.key) + '">Details →</a>' +
          healthBtn +
          reachBtn +
          '<button type="button" class="cs3d-pop-link" data-cs3d-orbit-node>Umfliegen</button>' +
          '<button type="button" class="cs3d-pop-link" data-cs3d-start-los>Sichtlinie</button>' +
        '</div>';

      var rBtn = wrap.querySelector('[data-cs3d-load-reach]');
      if (rBtn) {
        rBtn.addEventListener('click', function () {
          state.focusedKey = props.key;
          loadRepeaterReach(props.key, rawName, coord);
          rBtn.textContent = 'Reach ✓';
        });
      }

      wrap.querySelector('[data-cs3d-orbit-node]').addEventListener('click', function () {
        if (state.popup) state.popup.remove();
        flyToNode({ public_key: props.key, name: rawName, role: props.role, lat: coord[1], lon: coord[0] }, false);
      });

      wrap.querySelector('[data-cs3d-start-los]').addEventListener('click', function () {
        state.losResult = null;
        state.losStart = { key: props.key, name: rawName, coord: coord };
        if (state.prefs.collapsed) { state.prefs.collapsed = false; updateDockUi(); }
        updateLosBox();
        if (state.popup) state.popup.remove();
      });

      if (state.popup) state.popup.remove();
      var popKey = props.key;
      state.focusedKey = popKey;
      markWorldDirty();
      startAnimation();
      state.popup = new state.maplibregl.Popup({ closeButton: true, maxWidth: '280px', offset: 12 })
        .setLngLat(coord)
        .setDOMContent(wrap)
        .addTo(state.map);
      state.popup.on('close', function () {
        if (state.reachData && state.reachData.key === popKey) clearReach();
        if (state.focusedKey === popKey) { state.focusedKey = null; markWorldDirty(); }
      });
    });
  }

  function makeRouteLayers() {
    // Hop pulse rings are now rendered purely in WebGL inside worldLayer (zero GeoJSON terrain-drape overhead!)
  }

  function makeLayers() {
    state.terrainEnabled = Boolean(state.map.getTerrain && state.map.getTerrain());

    if (!state.map.getSource('cs3d-terrain')) {
      state.map.addSource('cs3d-terrain', {
        type: 'raster-dem',
        tiles: [TERRAIN_TILES],
        tileSize: 256,
        minzoom: 0,
        maxzoom: targetDemMaxZoom(),
        encoding: 'terrarium'
      });
    }
    // On Dark vector basemap ONLY (skip on Ultra-Perf): use a SEPARATE raster-dem source for hillshade
    if (state.prefs.basemap === 'dark' && currentQuality() !== 'ultra') {
      if (!state.map.getSource('cs3d-hillshade-dem')) {
        state.map.addSource('cs3d-hillshade-dem', {
          type: 'raster-dem',
          tiles: [TERRAIN_TILES],
          tileSize: 256,
          minzoom: 0,
          maxzoom: 12,
          encoding: 'terrarium'
        });
      }
      if (!state.map.getLayer('cs3d-hillshade')) {
        // Insert below roads/labels so dark vector map stays crisp while mountains get dramatic 3D depth!
        var firstSymbol = null;
        try {
          var styleLayers = (state.map.getStyle() && state.map.getStyle().layers) || [];
          for (var li = 0; li < styleLayers.length; li++) {
            if (styleLayers[li].type === 'symbol' || /road|highway|water|boundary/i.test(styleLayers[li].id)) {
              firstSymbol = styleLayers[li].id;
              break;
            }
          }
        } catch (_) {}
        state.map.addLayer({
          id: 'cs3d-hillshade',
          type: 'hillshade',
          source: 'cs3d-hillshade-dem',
          paint: {
            'hillshade-exaggeration': 0.72,
            'hillshade-highlight-color': '#9b8ce0',
            'hillshade-shadow-color': '#03030a',
            'hillshade-accent-color': '#2e2459',
            'hillshade-illumination-direction': 315
          }
        }, firstSymbol || undefined);
      }
    }

    if (!state.terrainEnabled) {
      var enableTerrainNow = function () {
        if (state.terrainEnabled || !state.map) return;
        try {
          state.map.setTerrain({ source: 'cs3d-terrain', exaggeration: state.prefs.exaggeration });
          state.terrainEnabled = true;
        } catch (_) {}
      };
      enableTerrainNow();
      if (!state.terrainEnabled) {
        var onTerrainSource = function (event) {
          if (state.terrainEnabled || !event || event.sourceId !== 'cs3d-terrain' || !event.isSourceLoaded) return;
          state.map.off('sourcedata', onTerrainSource);
          enableTerrainNow();
        };
        state.map.on('sourcedata', onTerrainSource);
      }
    }

    applyMood();
    makeRouteLayers();

    if (!state.map.getSource('cs3d-reach-labels')) {
      state.map.addSource('cs3d-reach-labels', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    }
    if (!state.map.getLayer('cs3d-reach-dist')) {
      state.map.addLayer({
        id: 'cs3d-reach-dist',
        type: 'symbol',
        source: 'cs3d-reach-labels',
        layout: { 'text-field': ['get', 'label'], 'text-size': 10, 'text-allow-overlap': false },
        paint: { 'text-color': '#a5f3fc', 'text-halo-color': '#0f0a24', 'text-halo-width': 1.5 }
      });
    }

    if (!state.map.getSource('cs3d-nodes')) {
      state.map.addSource('cs3d-nodes', { type: 'geojson', data: featureCollection() });
    }
    // 100% invisible click/touch hitbox (NO ugly draped circles on the mountains!)
    if (!state.map.getLayer('cs3d-node-hitbox')) {
      state.map.addLayer({
        id: 'cs3d-node-hitbox',
        type: 'circle',
        source: 'cs3d-nodes',
        paint: {
          'circle-radius': isMobileViewport() ? 15 : 10,
          'circle-color': '#ffffff',
          'circle-opacity': 0,
          'circle-stroke-width': 0,
          'circle-stroke-opacity': 0
        }
      });
    }
    if (!state.map.getLayer('cs3d-node-labels')) {
      state.map.addLayer({
        id: 'cs3d-node-labels',
        type: 'symbol',
        source: 'cs3d-nodes',
        minzoom: 9.2,
        layout: {
          'visibility': state.prefs.labelsEnabled ? 'visible' : 'none',
          'text-field': ['get', 'name'],
          'text-size': ['interpolate', ['linear'], ['zoom'], 9.2, 9.5, 11.5, 11, 13.5, 12.5],
          'text-padding': 12,
          'text-offset': [0, 1.0],
          'text-anchor': 'top',
          'text-allow-overlap': false,
          'symbol-sort-key': ['case', ['==', ['get', 'role'], 'repeater'], 1, ['==', ['get', 'role'], 'room'], 2, 10]
        },
        paint: {
          'text-color': '#f1f5f9',
          'text-halo-color': 'rgba(10, 8, 28, 0.9)',
          'text-halo-width': 1.4,
          'text-halo-blur': 1.0,
          // Valid MapLibre top-level interpolate expression (zoom MUST be at top-level!)
          'text-opacity': [
            'interpolate', ['linear'], ['zoom'],
            9.2, ['case', ['any', ['==', ['get', 'role'], 'repeater'], ['==', ['get', 'role'], 'room']], 0.72, 0],
            11.4, ['case', ['any', ['==', ['get', 'role'], 'repeater'], ['==', ['get', 'role'], 'room']], 0.96, 0],
            12.3, ['case', ['any', ['==', ['get', 'role'], 'repeater'], ['==', ['get', 'role'], 'room']], 0.98, 0.82]
          ]
        }
      });
    }

    if (!state.map.getLayer('cs3d-world')) {
      try { state.map.addLayer(worldLayer); } catch (e) { console.warn('[corescope-3d] world layer unavailable', e); }
    }
    if (!state.map.getLayer('cs3d-arcs')) {
      try { state.map.addLayer(arcLayer); } catch (e) { console.warn('[corescope-3d] arc layer unavailable', e); }
    }
    updateReachLabels();
  }

  function switchBasemap(key) {
    if (!BASEMAPS[key] || !state.map || state.prefs.basemap === key) return;
    state.prefs.basemap = key;
    savePrefs();
    updateDockUi();
    state.map.once('style.load', function () {
      makeLayers();
      updateSource();
    });
    state.map.setStyle(styleForBasemap(key));
  }

  function updateDockUi() {
    if (!state.dock) return;
    state.dock.classList.toggle('collapsed', Boolean(state.prefs.collapsed));
    var toggleBtn = state.dock.querySelector('[data-cs3d-collapse]');
    if (toggleBtn) toggleBtn.textContent = state.prefs.collapsed ? 'Menü' : '–';
    state.dock.querySelectorAll('[data-cs3d-bm]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-cs3d-bm') === state.prefs.basemap);
    });
    state.dock.querySelectorAll('[data-cs3d-mood]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-cs3d-mood') === state.prefs.mood);
    });
    state.dock.querySelectorAll('[data-cs3d-role]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-cs3d-role') === state.prefs.roleFilter);
    });
    state.dock.querySelectorAll('[data-cs3d-qual]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-cs3d-qual') === currentQuality());
    });
    var exVal = state.dock.querySelector('[data-cs3d-ex-val]');
    if (exVal) exVal.textContent = state.prefs.exaggeration.toFixed(2) + '×';
  }

  function buildLoaderUi(parent) {
    var loader = document.createElement('div');
    loader.className = 'cs3d-loader';
    loader.innerHTML =
      '<div class="cs3d-loader-card">' +
        '<div class="cs3d-loader-title">🏔 CarinthiaMesh 3D Terrain</div>' +
        '<div class="cs3d-loader-sub" data-cs3d-load-sub>Initialisiere 3D-Ansicht…</div>' +
        '<div class="cs3d-loader-bar"><div class="cs3d-loader-fill" data-cs3d-load-fill></div></div>' +
        '<button type="button" class="cs3d-loader-skip" data-cs3d-load-skip>Sofort starten</button>' +
      '</div>';
    parent.appendChild(loader);
    state.loaderEl = loader;

    var topbar = document.createElement('div');
    topbar.className = 'cs3d-topbar';
    topbar.innerHTML =
      '<span class="cs3d-topbar-dot"></span>' +
      '<span>CarinthiaMesh 3D</span>' +
      '<span class="cs3d-topbar-meta" data-cs3d-top-meta>Lädt…</span>';
    parent.appendChild(topbar);
    state.topbarEl = topbar;

    var exitPill = document.createElement('button');
    exitPill.type = 'button';
    exitPill.className = 'cs3d-exit-pill';
    exitPill.textContent = '✕ Zurück zu 2D';
    exitPill.title = '3D-Ansicht beenden';
    exitPill.addEventListener('click', deactivate);
    parent.appendChild(exitPill);
  }

  function setLoaderProgress(pct, text) {
    if (!state.loaderEl) return;
    var fill = state.loaderEl.querySelector('[data-cs3d-load-fill]');
    var sub = state.loaderEl.querySelector('[data-cs3d-load-sub]');
    if (fill) fill.style.width = Math.max(4, Math.min(100, Math.round(pct))) + '%';
    if (sub && text != null) sub.textContent = text;
  }

  function hideLoader() {
    if (state.overlay) state.overlay.classList.add('cs3d-ready');
    if (state.loaderEl) {
      state.loaderEl.classList.add('hidden');
      setTimeout(function () {
        if (state.loaderEl) { state.loaderEl.remove(); state.loaderEl = null; }
      }, 400);
    }
    updateTopbar();
  }

  function buildFlightUi(parent) {
    var hud = document.createElement('div');
    hud.className = 'cs3d-flight-hud';
    hud.textContent = '✈ Papierflieger bereit…';
    parent.appendChild(hud);
    state.flightHud = hud;

    var tourHud = document.createElement('div');
    tourHud.className = 'cs3d-tour-hud';
    tourHud.innerHTML =
      '<div data-cs3d-tour-info>🏔 Gipfeltour…</div>' +
      '<button type="button" data-cs3d-tour-next title="Nächster Gipfel">Weiter ▸</button>' +
      '<button type="button" data-cs3d-tour-stop title="Tour beenden">Stop</button>';
    tourHud.querySelector('[data-cs3d-tour-next]').addEventListener('click', function () {
      if (state.tourActive) nextTourStop();
    });
    tourHud.querySelector('[data-cs3d-tour-stop]').addEventListener('click', function () {
      stopTour();
      stopOrbit();
    });
    parent.appendChild(tourHud);
    state.tourHud = tourHud;

    var demoCard = document.createElement('div');
    demoCard.className = 'cs3d-demo-card';
    demoCard.innerHTML =
      '<div class="cs3d-demo-head">' +
        '<span>📡 Wie funktioniert MeshCore?</span>' +
        '<button type="button" class="cs3d-icon-btn" data-cs3d-demo-close>×</button>' +
      '</div>' +
      '<div class="cs3d-demo-tabs">' +
        '<button type="button" data-cs3d-demo-mode="0hop">Direkt</button>' +
        '<button type="button" data-cs3d-demo-mode="1hop">1 Hop</button>' +
        '<button type="button" data-cs3d-demo-mode="multihop">Multi-Hop</button>' +
        '<button type="button" data-cs3d-demo-mode="flood">Flood/Dir</button>' +
      '</div>' +
      '<div class="cs3d-demo-story" data-cs3d-demo-story>Wähle ein Szenario oben…</div>' +
      '<div class="cs3d-demo-foot">' +
        '<button type="button" class="cs3d-btn" data-cs3d-demo-replay>↻ Nochmal abspielen</button>' +
      '</div>';
    demoCard.querySelector('[data-cs3d-demo-close]').addEventListener('click', stopDemo);
    demoCard.querySelector('[data-cs3d-demo-replay]').addEventListener('click', function () {
      runDemoScenario(state.demoMode);
    });
    demoCard.querySelectorAll('[data-cs3d-demo-mode]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        runDemoScenario(btn.getAttribute('data-cs3d-demo-mode'));
      });
    });
    parent.appendChild(demoCard);
    state.demoCard = demoCard;

    var pad = document.createElement('div');
    pad.className = 'cs3d-flight-pad' + (state.page === 'live' ? ' cs3d-pad-live' : '');
    pad.innerHTML =
      '<button type="button" data-k="w" title="Steigen">▲</button>' +
      '<button type="button" data-k="shift" title="Boost">⚡</button>' +
      '<button type="button" data-k="s" title="Sinken">▼</button>' +
      '<button type="button" data-k="a" title="Links">◀</button>' +
      '<button type="button" data-k=" " title="Bremsen">–</button>' +
      '<button type="button" data-k="d" title="Rechts">▶</button>';
    pad.querySelectorAll('button').forEach(function (b) {
      var key = b.getAttribute('data-k');
      var down = function (ev) { ev.preventDefault(); state.keys[key] = true; b.classList.add('pressed'); };
      var up = function (ev) { ev.preventDefault(); delete state.keys[key]; b.classList.remove('pressed'); };
      b.addEventListener('pointerdown', down);
      b.addEventListener('pointerup', up);
      b.addEventListener('pointerleave', up);
      b.addEventListener('pointercancel', up);
    });
    parent.appendChild(pad);
    state.flightPad = pad;
  }

  function updateSchemaStats() {
    if (!state.dock) return;
    var el = state.dock.querySelector('[data-cs3d-schema-stats]');
    if (!el) return;
    if (!state.prefs.schemaCheck) {
      el.classList.remove('visible');
      el.innerHTML = '';
      return;
    }
    var ok = 0, offList = [];
    state.nodes.forEach(function (n) {
      var r = String(n.role || '').toLowerCase();
      if (r !== 'repeater' && r !== 'room') return;
      var c = coordinates(n);
      if (!c) return;
      if (isOffSchemaNode(r, n.name, c)) offList.push(n);
      else ok++;
    });
    offList.sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); });
    el.classList.add('visible');
    var listHtml = offList.length
      ? ('<div class="cs3d-schema-list">' + offList.map(function (n, idx) {
          return '<button type="button" data-cs3d-schema-jump="' + idx + '">⚠ ' + escHtml(n.name || nodeKey(n).slice(0, 10)) + '</button>';
        }).join('') + '</div>')
      : '<div style="margin-top:4px;color:#86efac;">Alle erfassten Knoten in Kärnten sind konform!</div>';
    el.innerHTML =
      '<div>🟢 Konform: <strong>' + ok + '</strong> · ⚠ Abweichend: <strong style="color:#f5c542">' + offList.length + '</strong></div>' +
      listHtml;
    el.querySelectorAll('[data-cs3d-schema-jump]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var n = offList[Number(btn.getAttribute('data-cs3d-schema-jump'))];
        if (n) flyToNode(n, false);
      });
    });
  }

  // ---- ORF-Wetterpanorama / Mesh-TV Mode & Chill Music Player ------------
  var TV_EMBED_KEY = 'cs3d_tv_embed_url_v1';
  var TV_RADIO_STREAMS = [
    { name: 'SomaFM Groove Salad', url: 'https://ice1.somafm.com/groovesalad-128-mp3' },
    { name: 'SomaFM Drone Zone', url: 'https://ice1.somafm.com/dronezone-128-mp3' },
    { name: 'SomaFM Space Station', url: 'https://ice1.somafm.com/spacestation-128-mp3' }
  ];

  function toStreamingEmbedUrl(raw) {
    var u = String(raw || '').trim();
    if (!u) return '';
    // Spotify: open.spotify.com/(playlist|album|track|artist|episode)/ID
    var sp = u.match(/open\.spotify\.com\/(?:intl-[a-z]{2}\/)?(playlist|album|track|artist|episode)\/([A-Za-z0-9]+)/i);
    if (sp) return 'https://open.spotify.com/embed/' + sp[1].toLowerCase() + '/' + sp[2] + '?utm_source=generator&theme=0';
    // YouTube playlist: list=ID
    var ytp = u.match(/[?&]list=([A-Za-z0-9_-]+)/);
    var ytv = u.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/live\/)([A-Za-z0-9_-]{11})/);
    if (ytv) {
      return 'https://www.youtube-nocookie.com/embed/' + ytv[1] + '?autoplay=1' + (ytp ? ('&list=' + ytp[1]) : '');
    }
    if (ytp) {
      return 'https://www.youtube-nocookie.com/embed/videoseries?list=' + ytp[1] + '&autoplay=1';
    }
    if (/^https:\/\/(open\.spotify\.com\/embed|www\.youtube(-nocookie)?\.com\/embed|w\.soundcloud\.com\/player)/i.test(u)) {
      return u;
    }
    return '';
  }

  function stopTvAudio() {
    var a = state.tvAudio;
    if (a.timer) { clearInterval(a.timer); a.timer = null; }
    if (a.ctx) { try { a.ctx.close(); } catch (_) {} a.ctx = null; a.gain = null; }
    if (a.el) { try { a.el.pause(); a.el.src = ''; } catch (_) {} a.el = null; }
    a.playing = false;
    a.mode = 'off';
    if (state.tvEl) {
      var wrap = state.tvEl.querySelector('[data-cs3d-tv-embed]');
      if (wrap) { wrap.innerHTML = ''; wrap.classList.remove('visible'); }
    }
    updateTvAudioUi();
  }

  function startTvAmbientSynth() {
    stopTvAudio();
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    var ctx = new AC();
    var master = ctx.createGain();
    master.gain.value = state.tvAudio.volume * 0.22;
    var filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 680;
    filter.connect(master);
    master.connect(ctx.destination);

    // Warm Alpine "Wetterpanorama" major-9th chords
    var chords = [
      [174.61, 220.00, 261.63, 329.63, 392.00], // Fmaj9
      [130.81, 196.00, 246.94, 293.66, 329.63], // Cmaj9
      [220.00, 261.63, 329.63, 392.00, 493.88], // Am9
      [196.00, 246.94, 293.66, 329.63, 440.00]  // G6/9
    ];
    var ci = 0;
    function playChord() {
      if (!state.tvAudio.ctx) return;
      var now = ctx.currentTime;
      var notes = chords[ci % chords.length];
      ci++;
      notes.forEach(function (freq, idx) {
        var osc = ctx.createOscillator();
        var g = ctx.createGain();
        osc.type = idx % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.value = freq;
        osc.detune.value = (idx - 2) * 3.5;
        g.gain.setValueAtTime(0.0001, now);
        g.gain.linearRampToValueAtTime(0.14 / notes.length, now + 2.2);
        g.gain.setValueAtTime(0.12 / notes.length, now + 5.2);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 8.0);
        osc.connect(g);
        g.connect(filter);
        osc.start(now);
        osc.stop(now + 8.2);
      });
    }
    state.tvAudio.ctx = ctx;
    state.tvAudio.gain = master;
    state.tvAudio.mode = 'synth';
    state.tvAudio.playing = true;
    playChord();
    state.tvAudio.timer = setInterval(playChord, 6800);
    updateTvAudioUi();
  }

  function startTvRadio(url) {
    stopTvAudio();
    var el = new Audio(url);
    el.crossOrigin = 'anonymous';
    el.volume = state.tvAudio.volume;
    el.play().catch(function () {});
    state.tvAudio.el = el;
    state.tvAudio.radioUrl = url;
    state.tvAudio.mode = 'radio';
    state.tvAudio.playing = true;
    updateTvAudioUi();
  }

  function startTvEmbed(rawUrl) {
    var emb = toStreamingEmbedUrl(rawUrl);
    if (!emb || !state.tvEl) return false;
    stopTvAudio();
    try { localStorage.setItem(TV_EMBED_KEY, rawUrl); } catch (_) {}
    state.tvAudio.embedUrl = emb;
    state.tvAudio.mode = 'embed';
    state.tvAudio.playing = true;
    var wrap = state.tvEl.querySelector('[data-cs3d-tv-embed]');
    if (wrap) {
      var isSpotify = emb.indexOf('spotify.com') !== -1;
      wrap.innerHTML =
        '<iframe src="' + escHtml(emb) + '" width="100%" height="' + (isSpotify ? '152' : '168') + '" ' +
        'frameborder="0" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" loading="lazy"></iframe>';
      wrap.classList.add('visible');
    }
    updateTvAudioUi();
    return true;
  }

  function updateTvAudioUi() {
    if (!state.tvEl) return;
    var a = state.tvAudio;
    var btn = state.tvEl.querySelector('[data-cs3d-tv-audio-toggle]');
    if (btn) {
      btn.textContent = a.playing ? (a.mode === 'synth' ? '🎵 Ambient AN' : (a.mode === 'radio' ? '📻 Radio AN' : '🎧 Stream AN')) : '🎵 Musik';
      btn.classList.toggle('active', a.playing);
    }
    state.tvEl.querySelectorAll('[data-cs3d-tv-src]').forEach(function (b) {
      var src = b.getAttribute('data-cs3d-tv-src');
      var on = (src === 'synth' && a.mode === 'synth') || (src === a.radioUrl && a.mode === 'radio');
      b.classList.toggle('active', on);
    });
  }

  function updateTvClockAndStats() {
    if (!state.tvEl || !state.tvActive) return;
    var now = Date.now();
    state.tvPktTimes = state.tvPktTimes.filter(function (t) { return now - t < 60000; });
    var d = new Date();
    var hh = String(d.getHours()).padStart(2, '0');
    var mm = String(d.getMinutes()).padStart(2, '0');
    var ss = String(d.getSeconds()).padStart(2, '0');
    var clk = state.tvEl.querySelector('[data-cs3d-tv-clock]');
    if (clk) clk.textContent = hh + ':' + mm + ':' + ss;
    var meta = state.tvEl.querySelector('[data-cs3d-tv-meta]');
    if (meta) meta.textContent = state.nodes.size + ' Nodes · ' + state.tvPktTimes.length + ' pkts/min';
  }

  function trackTvFeedPacket(pkt) {
    if (!pkt) return;
    var t = packetType(pkt);
    var pl = packetPayload(pkt);
    if (t === 'GRP_TXT') {
      var dec = pl.decrypted || {};
      var txt = String(dec.message || dec.text || pl.text || pl.message || pl.body || (pkt.decoded && pkt.decoded.text) || '').trim();
      var from = String(dec.sender || pl.sender || '').trim();
      if (txt) {
        var combined = (from ? (from + ': ' + txt) : txt).replace(/\s+/g, ' ');
        if (combined.length > 96) combined = combined.slice(0, 93) + '…';
        state.tvLastPublicMsg = combined;
      }
    } else if (t === 'ADVERT') {
      var advName = String(pl.name || pl.adv_name || pkt.sender_name || pkt.node_name || '').trim();
      if (!advName && pl.pubkey) {
        var nd = state.nodes.get(String(pl.pubkey).toUpperCase());
        if (nd && nd.name) advName = nd.name;
      }
      if (advName) state.tvLastAdvert = advName;
    }
  }

  function updateTvTicker() {
    if (!state.tvEl || !state.tvActive) return;
    var track = state.tvEl.querySelector('[data-cs3d-tv-ticker]');
    var statsEl = state.tvEl.querySelector('[data-cs3d-tv-footer-stats]');
    if (!track) return;
    var onlineRpts = 0, totalRpts = 0;
    var latestH = null, latestHTs = 0;
    state.health.forEach(function (h) {
      totalRpts++;
      var isOn = (h.status === 'online' || h.online === 1);
      if (isOn) onlineRpts++;
      var rawTs = h.last_seen || h.updated_at || h.ts || 0;
      var tsVal = (typeof rawTs === 'string') ? (Date.parse(rawTs) || 0) : Number(rawTs || 0);
      if (isOn && tsVal > latestHTs) { latestHTs = tsVal; latestH = h; }
    });
    if (statsEl) {
      var pills = [];
      if (totalRpts > 0) pills.push('<span class="cs3d-tv-fstat cs3d-tv-fstat-ok">● ' + onlineRpts + '/' + totalRpts + ' RPT</span>');
      pills.push('<span class="cs3d-tv-fstat">' + state.nodes.size + ' Nodes</span>');
      pills.push('<span class="cs3d-tv-fstat">' + state.tvPktTimes.length + '/min</span>');
      statsEl.innerHTML = pills.join('');
    }
    var segs = [];
    if (state.tvLastPublicMsg) {
      segs.push('<span class="cs3d-tk-item"><span class="cs3d-tk-tag cs3d-tk-pub">PUBLIC</span>' + escHtml(state.tvLastPublicMsg) + '</span>');
    }
    if (state.tvLastAdvert) {
      segs.push('<span class="cs3d-tk-item"><span class="cs3d-tk-tag cs3d-tk-adv">ADVERT</span>' + escHtml(state.tvLastAdvert) + '</span>');
    }
    if (latestH) {
      var hParts = [];
      if (latestH.batt_mv) hParts.push((latestH.batt_mv / 1000).toFixed(2) + 'V' + (latestH.batt_pct != null ? (' · ' + Math.round(latestH.batt_pct) + '%') : ''));
      if (latestH.temp_c != null) hParts.push(Number(latestH.temp_c).toFixed(1) + '°C');
      var hName = latestH.name || (latestH.pubkey ? latestH.pubkey.slice(0, 8) : 'Repeater');
      segs.push('<span class="cs3d-tk-item"><span class="cs3d-tk-tag cs3d-tk-hlth">HEALTH</span>' + escHtml(hName + (hParts.length ? (' (' + hParts.join(' · ') + ')') : ' · online')) + '</span>');
    }
    segs.push('<span class="cs3d-tk-item"><span class="cs3d-tk-tag cs3d-tk-net">MESH</span>CarinthiaMesh 869.618 MHz · SF8 · Live 3D Panorama</span>');
    var single = segs.join('<span class="cs3d-tk-sep">◆</span>');
    // Repeat items inside each half so even short feeds fill wide monitors 100% seamlessly
    var half = single + '<span class="cs3d-tk-sep">◆</span>' + single + '<span class="cs3d-tk-sep">◆</span>';
    if (track.getAttribute('data-sig') !== single) {
      track.setAttribute('data-sig', single);
      track.innerHTML =
        '<div class="cs3d-tv-ticker-group">' + half + '</div>' +
        '<div class="cs3d-tv-ticker-group">' + half + '</div>';
    }
  }

  function clearTvCallouts() {
    if (state.tvSummitMarker) { try { state.tvSummitMarker.remove(); } catch (_) {} state.tvSummitMarker = null; }
    state.tvFeaturedRoute = null;
    state.tvCalloutKey = null;
    if (state.tvActive) applyTvLabelSpotlight(true, null);
    if (state.tvPktTagEl) state.tvPktTagEl.style.opacity = '0';
  }

  function setTvSummitCallout(coord, title, sub, hideKey) {
    clearTvCallouts();
    if (!state.map || !state.maplibregl || !coord) return;
    state.tvCalloutKey = hideKey || null;
    applyTvLabelSpotlight(true, state.tvCalloutKey);
    var el = document.createElement('div');
    el.className = 'cs3d-3d-callout-wrap';
    el.innerHTML =
      '<div class="cs3d-3d-callout">' +
        '<div class="cs3d-3d-callout-title">' + escHtml(title) + '</div>' +
        (sub ? ('<div class="cs3d-3d-callout-sub">' + escHtml(sub) + '</div>') : '') +
      '</div>';
    state.tvSummitMarker = new state.maplibregl.Marker({ element: el, anchor: 'bottom', offset: [0, -24] })
      .setLngLat(coord)
      .addTo(state.map);
  }

  function applyTvLabelSpotlight(dimmed, hiddenKey) {
    if (!state.map || !state.map.getLayer('cs3d-node-labels')) return;
    try {
      function mkRoleCase(rptVal, otherVal) {
        if (hiddenKey) {
          return ['case',
            ['==', ['get', 'key'], hiddenKey], 0,
            ['any', ['==', ['get', 'role'], 'repeater'], ['==', ['get', 'role'], 'room']], rptVal,
            otherVal
          ];
        }
        return ['case',
          ['any', ['==', ['get', 'role'], 'repeater'], ['==', ['get', 'role'], 'room']], rptVal,
          otherVal
        ];
      }
      state.map.setPaintProperty('cs3d-node-labels', 'text-opacity', dimmed
        ? [
            'interpolate', ['linear'], ['zoom'],
            9.2, mkRoleCase(0.32, 0),
            12.0, mkRoleCase(0.52, 0)
          ]
        : [
            'interpolate', ['linear'], ['zoom'],
            9.2, mkRoleCase(0.72, 0),
            11.4, mkRoleCase(0.96, 0),
            12.3, mkRoleCase(0.98, 0.82)
          ]);
    } catch (_) {}
  }

  function setTvLowerThird(badgeText, badgeColor, titleText, subText, quoteText) {
    if (!state.tvEl) return;
    var box = state.tvEl.querySelector('[data-cs3d-tv-lower]');
    if (!box) return;
    var sig = badgeText + '|' + titleText + '|' + (subText || '') + '|' + (quoteText || '');
    if (box.getAttribute('data-sig') === sig) return;
    box.setAttribute('data-sig', sig);
    box.style.setProperty('--tv-accent', badgeColor || '#8b5cf6');
    box.classList.remove('cs3d-tv-lower-anim');
    void box.offsetWidth;
    box.innerHTML =
      '<div class="cs3d-tv-l-top">' +
        '<span class="cs3d-tv-badge" style="background:' + escHtml(badgeColor) + '33;border-color:' + escHtml(badgeColor) + ';color:#fff;">' + escHtml(badgeText) + '</span>' +
        '<span class="cs3d-tv-l-title">' + escHtml(titleText) + '</span>' +
      '</div>' +
      (subText ? ('<div class="cs3d-tv-l-sub">' + escHtml(subText) + '</div>') : '') +
      (quoteText ? ('<div class="cs3d-tv-l-quote">„' + escHtml(quoteText) + '“</div>') : '');
    box.classList.add('cs3d-tv-lower-anim');
  }

  function resolveNodeNameNear(coord) {
    if (!coord) return null;
    var best = null, bestD = 800;
    state.nodes.forEach(function (n) {
      var c = coordinates(n);
      if (!c) return;
      var d = haversine(coord, c);
      if (d < bestD) { bestD = d; best = n.name || nodeKey(n).slice(0, 8); }
    });
    return best;
  }

  // Stage incoming 3+ hop packets for 2.6s so late repeater/observer reports complete the full path before playback
  function stageTvRoute(pkt, route) {
    if (!state.tvActive || !pkt || !route) return;
    var hashKey = String(pkt.hash || pkt.id || route.key);
    var existing = state.tvStageMap.get(hashKey);
    if (existing) {
      // Keep the observation with the longest/most complete hop chain
      if (route.coords.length > existing.route.coords.length || route.hopsCount > existing.route.hopsCount) {
        existing.pkt = pkt;
        existing.route = route;
      }
      return;
    }
    var entry = { pkt: pkt, route: route, timer: null };
    // Pre-warm destination DEM & basemap tiles during the 5s staging window so the glide is 100% cache-warm!
    if (route.coords && route.coords.length) {
      var midPt = route.coords[Math.floor(route.coords.length / 2)];
      prewarmPointTiles(midPt, state.prefs.basemap);
    }
    entry.timer = setTimeout(function () {
      state.tvStageMap.delete(hashKey);
      if (!state.tvActive) return;
      state.tvQueue.push({ pkt: entry.pkt, route: entry.route });
      if (state.tvQueue.length > 4) state.tvQueue.shift();
      processTvQueue();
    }, 5000);
    state.tvStageMap.set(hashKey, entry);
  }

  function processTvQueue() {
    if (!state.tvActive || !state.map) return;
    if (state.isFlying) {
      if (!state.tvQueueTimer) state.tvQueueTimer = setTimeout(function () { state.tvQueueTimer = null; processTvQueue(); }, 600);
      return;
    }
    var nowMs = Date.now();
    var waitLeft = state.tvNextReadyAt - nowMs;
    if (waitLeft > 0) {
      if (!state.tvQueueTimer) state.tvQueueTimer = setTimeout(function () { state.tvQueueTimer = null; processTvQueue(); }, waitLeft + 100);
      return;
    }
    // Every 3 featured packet routes, weave in 1 calm Carinthia Repeater Summit Panorama!
    if (state.tvRoutesSinceSummit >= 3) {
      state.tvRoutesSinceSummit = 0;
      nextTvSummit();
      return;
    }
    if (!state.tvQueue.length) return;
    // Always play the freshest complete multi-hop route
    var item = state.tvQueue.pop();
    state.tvQueue = [];
    if (item) {
      state.tvRoutesSinceSummit++;
      playTvChoreographedRoute(item.pkt, item.route);
    }
  }

  function stopTvSweep() {
    if (state.tvSweepRaf) { cancelAnimationFrame(state.tvSweepRaf); state.tvSweepRaf = null; }
    if (state.tvSweepTimer) { clearTimeout(state.tvSweepTimer); state.tvSweepTimer = null; }
  }

  // Native GPU-paced continuous 1.8 deg/sec TV drift via linear easeTo() in 120-deg steps (<180 deg!)
  function startTvSweep(degPerSec) {
    stopTvSweep();
    if (!state.tvActive || !state.map || state.isFlying || !degPerSec) return;
    var spanDeg = degPerSec > 0 ? 120 : -120;
    var dur = Math.round((Math.abs(spanDeg) / Math.abs(degPerSec)) * 1000);
    state.map.easeTo({
      bearing: state.map.getBearing() + spanDeg,
      duration: dur,
      essential: true,
      freezeElevation: true,
      easing: function (t) { return t; }
    });
    state.tvSweepTimer = setTimeout(function () {
      if (state.tvActive && !state.isFlying) startTvSweep(degPerSec);
    }, dur - 80);
  }

  function playTvChoreographedRoute(pkt, route) {
    if (!state.tvActive || !pkt || !route || route.coords.length < 3) return;
    var typeName = packetType(pkt);
    if (typeName === 'ANON_REQ' || route.hopsCount < 3) return;

    var nowMs = Date.now();
    state.tvLastFollowTs = nowMs;
    state.tvPktTimes.push(nowMs);
    updateTvClockAndStats();

    var color = typeColor(typeName);
    var payload = packetPayload(pkt);
    var hopNames = (Array.isArray(route.names) && route.names.length) ? route.names.slice() : [];
    var totalKm = 0;
    var minLng = Infinity, maxLng = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (var i = 0; i < route.coords.length; i++) {
      var pt = route.coords[i];
      if (pt[0] < minLng) minLng = pt[0];
      if (pt[0] > maxLng) maxLng = pt[0];
      if (pt[1] < minLat) minLat = pt[1];
      if (pt[1] > maxLat) maxLat = pt[1];
      if (i > 0) totalKm += haversine(route.coords[i - 1], pt) / 1000;
      if (!hopNames.length) {
        var nm = resolveNodeNameNear(pt);
        if (nm && hopNames[hopNames.length - 1] !== nm) hopNames.push(nm);
      }
    }
    var title = hopNames.length > 4
      ? (hopNames[0] + ' → ' + hopNames[1] + ' → … → ' + hopNames[hopNames.length - 1])
      : (hopNames.join(' → ') || 'Multi-Hop Route');

    var metaParts = [];
    metaParts.push(route.hopsCount + ' Hops');
    if (totalKm > 0.2) metaParts.push(totalKm.toFixed(1) + ' km');
    if (pkt.scope_name) metaParts.push(pkt.scope_name);
    var snr = pkt.snr != null ? pkt.snr : pkt.rxSnr;
    var rssi = pkt.rssi != null ? pkt.rssi : pkt.rxRssi;
    if (snr != null && isFinite(snr)) metaParts.push('SNR ' + Number(snr).toFixed(1) + ' dB');
    if (rssi != null && isFinite(rssi)) metaParts.push(Math.round(rssi) + ' dBm');

    var msgRaw = '';
    if (typeName === 'GRP_TXT' || typeName === 'TXT_MSG') {
      var dec = payload.decrypted || {};
      var txt = dec.message || dec.text || payload.text || payload.message || payload.body || (pkt.decoded && pkt.decoded.text) || '';
      var from = dec.sender || payload.sender || '';
      msgRaw = (from && txt) ? (from + ': ' + txt) : String(txt || '').trim();
      if (msgRaw.length > 140) msgRaw = msgRaw.slice(0, 137) + '…';
    }

    setTvLowerThird(typeName, color, title, metaParts.join(' · '), msgRaw);
    var tickEntry = '[' + typeName + '] ' + title + ' (' + route.hopsCount + ' Hops · ' + totalKm.toFixed(0) + ' km)';
    state.tvTickerItems.unshift(tickEntry);
    if (state.tvTickerItems.length > 8) state.tvTickerItems.pop();
    updateTvTicker();

    // Step 1: Use MapLibre's NATIVE cameraForBounds() so the ENTIRE path fits 100% on BOTH Mobile portrait & Desktop!
    if (state.tvIdleTimer) { clearTimeout(state.tvIdleTimer); state.tvIdleTimer = null; }
    var midLng = (minLng + maxLng) / 2;
    var midLat = (minLat + maxLat) / 2;
    var spanKm = haversine([minLng, minLat], [maxLng, maxLat]) / 1000;
    var pitch = spanKm < 35 ? 58 : (spanKm < 90 ? 50 : (spanKm < 180 ? 44 : 38));
    var z = spanKm < 35 ? 11.2 : (spanKm < 90 ? 9.8 : (spanKm < 180 ? 8.6 : 7.6));
    var mob = isMobileViewport();
    if (typeof state.map.cameraForBounds === 'function') {
      try {
        var fitted = state.map.cameraForBounds([[minLng, minLat], [maxLng, maxLat]], {
          padding: mob
            ? { top: 88, bottom: 155, left: 32, right: 32 }
            : { top: 96, bottom: 150, left: 96, right: 96 },
          pitch: pitch,
          bearing: state.map.getBearing(),
          maxZoom: 11.6
        });
        if (fitted && fitted.center && isFinite(fitted.zoom)) {
          midLng = fitted.center.lng != null ? fitted.center.lng : fitted.center[0];
          midLat = fitted.center.lat != null ? fitted.center.lat : fitted.center[1];
          // Slightly zoom out by 0.25 extra to guarantee 3D arc apex stays comfortably inside screen
          z = Math.max(6.2, fitted.zoom - 0.25);
        }
      } catch (_) {}
    }

    stopOrbit();
    stopTvSweep();
    // Scale glide duration smoothly with distance & zoom delta (same calm pace as Tour!)
    var curC = state.map.getCenter();
    var curZ = state.map.getZoom();
    var jumpKm = haversine([curC.lng, curC.lat], [midLng, midLat]) / 1000;
    var glideDur = Math.max(3200, Math.min(5200, Math.round(2600 + jumpKm * 18 + Math.abs(z - curZ) * 420)));
    var estTravelMs = HOP_MS * Math.max(2, route.coords.length - 1);
    var holdMs = 800;
    var pauseAfterFadeMs = 300;
    var driftRate = 1.8;
    state.tvNextReadyAt = Date.now() + glideDur + estTravelMs + holdMs + FADE_MS + pauseAfterFadeMs;
    var targetElev = groundElevation([midLng, midLat]) || 550;

    // Seamless continuous-rotation easeTo() handoff (no map.stop() glitch!)
    state.focusedKey = null;
    clearTvCallouts();
    markWorldDirty();
    glideTo(midLng, midLat, z, pitch, state.map.getBearing(), glideDur, function (endTs) {
      if (!state.tvActive || !state.active) return;
      // Step 2: Camera is in position -> launch the complete 3D hop-by-hop arc + 3D flying packet tag!
      route.rgb = hexRgb(route.hex);
      route.born = performance.now();
      route.pulsed = -1;
      route.opacityMul = 1.0;
      route.holdMs = holdMs;
      buildArcGeometry(route);
      state.routes.push(route);
      if (state.routes.length > MAX_ROUTES) dropRoutes(state.routes.splice(0, state.routes.length - MAX_ROUTES));
      state.tvFeaturedRoute = route;
      if (state.tvPktTagEl) {
        state.tvPktTagEl.innerHTML =
          '<span class="cs3d-pkt-pill" style="background:' + escHtml(color) + '44;border-color:' + escHtml(color) + ';">' + escHtml(typeName) + '</span> ' +
          '<strong>' + route.hopsCount + ' Hops</strong>' +
          (totalKm > 0.5 ? (' · ' + totalKm.toFixed(0) + ' km') : '') +
          (msgRaw ? ('<div class="cs3d-pkt-quote">„' + escHtml(msgRaw.slice(0, 64)) + '“</div>') : '');
      }
      startAnimation();
      startTvSweep(driftRate, endTs);
      setTimeout(function () { if (state.active && !state.isFlying) markWorldDirty(); }, 250);
      var totalShowMs = estTravelMs + holdMs + FADE_MS + pauseAfterFadeMs;
      state.tvNextReadyAt = Date.now() + totalShowMs;
      state.tvIdleTimer = setTimeout(nextTvSummit, totalShowMs + 3500);
      if (state.tvQueueTimer) clearTimeout(state.tvQueueTimer);
      state.tvQueueTimer = setTimeout(function () { state.tvQueueTimer = null; processTvQueue(); }, totalShowMs + 100);
    }, driftRate, targetElev);
  }

  async function pollTvPackets() {
    if (!state.tvActive || !state.active || document.hidden) return;
    try {
      var res = await fetch('/api/packets?limit=30', { credentials: 'same-origin' });
      if (!res.ok) return;
      var body = await res.json();
      var list = Array.isArray(body && body.packets) ? body.packets : [];
      var fresh = [];
      for (var i = list.length - 1; i >= 0; i--) {
        var p = list[i];
        trackTvFeedPacket(p);
        var h = p && (p.hash || p.id);
        if (!h || state.tvSeenHashes.has(h)) continue;
        state.tvSeenHashes.add(h);
        recordTvPacketRate(p);
        fresh.push(p);
      }
      updateTvTicker();
      if (state.tvSeenHashes.size > 500) state.tvSeenHashes.clear();
      // Feed unseen packets (3+ hops get choreographed, others fly softly at 20% opacity)
      fresh.slice(-6).forEach(function (p) {
        try { addRoute(p); } catch (_) {}
      });
    } catch (_) {}
  }

  function nextTvSummit() {
    if (!state.tvActive || !state.map) return;
    if (state.tvIdleTimer) { clearTimeout(state.tvIdleTimer); state.tvIdleTimer = null; }
    // Pick ANY repeater across the entire map (Carinthia, Styria, Slovenia, Vienna, Slovakia, Italy, ...)
    var allRpts = [];
    state.nodes.forEach(function (n) {
      if (String(n.role || '').toLowerCase() === 'repeater' && coordinates(n)) allRpts.push(n);
    });
    if (!allRpts.length) return;
    if (!state.tvVisitedRpts) state.tvVisitedRpts = [];
    var pool = allRpts.filter(function (n) { return state.tvVisitedRpts.indexOf(nodeKey(n)) === -1; });
    if (!pool.length) { state.tvVisitedRpts = []; pool = allRpts; }
    var node = pool[Math.floor(Math.random() * pool.length)];
    var key = nodeKey(node);
    state.tvVisitedRpts.push(key);
    if (state.tvVisitedRpts.length > 25) state.tvVisitedRpts.shift();

    var coord = coordinates(node);
    var elev = coord ? Math.round(cachedNodeElev(key, coord)) : 0;
    var h = getHealthFor(key);
    var sub = [];
    if (elev > 0) sub.push(elev + ' m Seehöhe');
    if (h && h.batt_mv) sub.push((h.batt_mv / 1000).toFixed(2) + ' V' + (h.batt_pct != null ? (' (' + Math.round(h.batt_pct) + '%)') : ''));
    if (h && h.temp_c != null) sub.push(Number(h.temp_c).toFixed(1) + ' °C');
    setTvLowerThird('PANORAMA', '#8b5cf6', '🏔 ' + (node.name || key.slice(0, 10)), sub.join(' · ') || 'MeshCore Repeater Panorama', '');
    updateTvTicker();
    if (coord) {
      stopOrbit();
      stopTvSweep();
      state.focusedKey = key;
      markWorldDirty();
      startAnimation();
      prewarmPointTiles(coord, state.prefs.basemap);
      var driftRate = 1.8;
      state.tvNextReadyAt = Date.now() + 11500;
      glideTo(coord[0], coord[1], 12.2, 62, state.map.getBearing(), 3400, function (endTs) {
        if (!state.tvActive) return;
        state.focusedKey = key;
        var freshElev = Math.round(groundElevation(coord));
        var subArr = [];
        if (freshElev > 0) subArr.push(freshElev + ' m Seehöhe');
        if (h && h.batt_mv) subArr.push((h.batt_mv / 1000).toFixed(2) + ' V' + (h.batt_pct != null ? (' (' + Math.round(h.batt_pct) + '%)') : ''));
        if (h && h.temp_c != null) subArr.push(Number(h.temp_c).toFixed(1) + ' °C');
        var subTxt = subArr.join(' · ') || 'MeshCore Repeater Panorama';
        setTvLowerThird('PANORAMA', '#8b5cf6', '🏔 ' + (node.name || key.slice(0, 10)), subTxt, '');
        setTvSummitCallout(coord, '🏔 ' + (node.name || key.slice(0, 10)), subTxt, key);
        startTvSweep(driftRate, endTs);
        startAnimation();
        setTimeout(function () { if (state.active && !state.isFlying) markWorldDirty(); }, 180);
        state.tvIdleTimer = setTimeout(nextTvSummit, 14000);
        if (state.tvQueueTimer) clearTimeout(state.tvQueueTimer);
        state.tvQueueTimer = setTimeout(function () { state.tvQueueTimer = null; processTvQueue(); }, 8500);
      }, driftRate, cachedNodeElev(key, coord));
    }
  }

  function buildTvUi(parent) {
    if (state.tvEl) state.tvEl.remove();
    var savedEmbed = '';
    try { savedEmbed = localStorage.getItem(TV_EMBED_KEY) || ''; } catch (_) {}
    var el = document.createElement('div');
    el.className = 'cs3d-tv-overlay';
    el.innerHTML =
      '<div class="cs3d-tv-bug">' +
        '<div class="cs3d-tv-bug-top"><span class="cs3d-tv-live-dot"></span><strong>CARINTHIAMESH</strong><span>PANORAMA</span></div>' +
        '<div class="cs3d-tv-bug-sub"><span data-cs3d-tv-clock>--:--:--</span> · <span data-cs3d-tv-meta>-- Nodes</span></div>' +
      '</div>' +
      '<div class="cs3d-tv-controls" data-cs3d-tv-controls>' +
        '<button type="button" data-cs3d-tv-audio-toggle>🔇 Musik</button>' +
        '<button type="button" data-cs3d-tv-next title="Nächster Gipfel">Gipfel ▸</button>' +
        '<button type="button" class="cs3d-tv-exit" data-cs3d-tv-exit>✕ TV aus</button>' +
        '<div class="cs3d-tv-music-panel" data-cs3d-tv-music-panel>' +
          '<div class="cs3d-tv-music-head"><span>🎵 Panorama-Musik</span><input type="range" min="0" max="1" step="0.05" value="' + state.tvAudio.volume + '" data-cs3d-tv-vol title="Lautstärke"></div>' +
          '<div class="cs3d-tv-music-grid">' +
            '<button type="button" data-cs3d-tv-src="synth">🏔 Alpine Ambient (Synth)</button>' +
            TV_RADIO_STREAMS.map(function (s) {
              return '<button type="button" data-cs3d-tv-src="' + escHtml(s.url) + '">📻 ' + escHtml(s.name) + '</button>';
            }).join('') +
            '<button type="button" data-cs3d-tv-preset-lofi>🎧 Lofi Girl (YouTube)</button>' +
            '<button type="button" data-cs3d-tv-src="off">⏹ Stumm</button>' +
          '</div>' +
          '<div class="cs3d-tv-embed-row">' +
            '<input type="url" placeholder="Spotify / YouTube Playlist-Link einfügen…" value="' + escHtml(savedEmbed) + '" data-cs3d-tv-url>' +
            '<button type="button" data-cs3d-tv-load-url>Play</button>' +
          '</div>' +
          '<div class="cs3d-tv-embed-box" data-cs3d-tv-embed></div>' +
        '</div>' +
      '</div>' +
      '<div class="cs3d-tv-lower" data-cs3d-tv-lower></div>' +
      '<div class="cs3d-tv-pkt-tag" data-cs3d-tv-pkt-tag></div>' +
      '<div class="cs3d-tv-ticker">' +
        '<div class="cs3d-tv-footer-stats" data-cs3d-tv-footer-stats></div>' +
        '<div class="cs3d-tv-ticker-wrap"><div class="cs3d-tv-ticker-track" data-cs3d-tv-ticker>🏔 CarinthiaMesh Alpen-Panorama…</div></div>' +
      '</div>';

    var panel = el.querySelector('[data-cs3d-tv-music-panel]');
    el.querySelector('[data-cs3d-tv-audio-toggle]').addEventListener('click', function () {
      panel.classList.toggle('open');
    });
    el.querySelector('[data-cs3d-tv-next]').addEventListener('click', nextTvSummit);
    el.querySelector('[data-cs3d-tv-exit]').addEventListener('click', stopTvMode);
    el.querySelector('[data-cs3d-tv-vol]').addEventListener('input', function (e) {
      state.tvAudio.volume = Number(e.target.value) || 0;
      if (state.tvAudio.el) state.tvAudio.el.volume = state.tvAudio.volume;
      if (state.tvAudio.gain) state.tvAudio.gain.gain.value = state.tvAudio.volume * 0.22;
    });
    el.querySelectorAll('[data-cs3d-tv-src]').forEach(function (b) {
      b.addEventListener('click', function () {
        var src = b.getAttribute('data-cs3d-tv-src');
        if (src === 'off') stopTvAudio();
        else if (src === 'synth') startTvAmbientSynth();
        else startTvRadio(src);
      });
    });
    el.querySelector('[data-cs3d-tv-preset-lofi]').addEventListener('click', function () {
      var lofiUrl = 'https://www.youtube.com/watch?v=jfKfPfyJRdk';
      var inp = el.querySelector('[data-cs3d-tv-url]');
      if (inp) inp.value = lofiUrl;
      startTvEmbed(lofiUrl);
    });
    el.querySelector('[data-cs3d-tv-load-url]').addEventListener('click', function () {
      var inp = el.querySelector('[data-cs3d-tv-url]');
      if (inp && inp.value.trim()) startTvEmbed(inp.value.trim());
    });

    parent.appendChild(el);
    state.tvEl = el;
    state.tvPktTagEl = el.querySelector('[data-cs3d-tv-pkt-tag]');
    updateTvAudioUi();
  }

  function wakeTvUi() {
    if (!state.tvActive) return;
    document.body.classList.remove('cs3d-tv-idle-ui');
    if (state.tvHideUiTimer) clearTimeout(state.tvHideUiTimer);
    state.tvHideUiTimer = setTimeout(function () {
      if (!state.tvActive) return;
      var panel = state.tvEl && state.tvEl.querySelector('[data-cs3d-tv-music-panel]');
      if (panel && panel.classList.contains('open')) return;
      document.body.classList.add('cs3d-tv-idle-ui');
    }, 4200);
  }

  function startTvMode() {
    if (!state.active || !state.map || state.tvActive) return;
    stopTour();
    stopOrbit();
    if (state.flight && state.flight.active) stopFlight();
    if (state.popup) { state.popup.remove(); state.popup = null; }
    state.tvActive = true;
    state.tvLastFollowTs = 0;
    state.tvNextReadyAt = 0;
    state.tvRoutesSinceSummit = 0;
    state.tvSeenHashes.clear();
    state.tvCountedHashes.clear();
    state.prefs.arcsEnabled = true;
    document.body.classList.add('cs3d-tv');
    applyTvLabelSpotlight(true);
    buildTvUi(state.stage);
    updateTvClockAndStats();
    updateTvTicker();
    state.tvClockTimer = setInterval(updateTvClockAndStats, 1000);
    window.addEventListener('pointermove', wakeTvUi);
    window.addEventListener('touchstart', wakeTvUi, { passive: true });
    wakeTvUi();
    // Start live packet poller immediately (3+ hops only!)
    setTvLowerThird('PANORAMA', '#8b5cf6', '📡 Warte auf 3+ Hop Live-Pakete…', 'Verfolgt automatisch weite Multi-Hop-Routen', '');
    pollTvPackets();
    // Pre-fetch latest Public channel message so ticker shows PUBLIC immediately
    fetch('/api/packets?limit=15&type=GRP_TXT', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (b) {
        var arr = Array.isArray(b && b.packets) ? b.packets : [];
        for (var j = arr.length - 1; j >= 0; j--) trackTvFeedPacket(arr[j]);
        updateTvTicker();
      })
      .catch(function () {});
    state.tvPollTimer = setInterval(pollTvPackets, 4500);
    // Idle fallback if no 3+ hop packet arrives within 6s -> start exploring repeaters right away!
    state.tvIdleTimer = setTimeout(nextTvSummit, 6000);
    // Watchdog: ensure TV mode NEVER stalls permanently if a timer/event was interrupted
    state.tvWatchdog = setInterval(function () {
      if (!state.tvActive || !state.active || state.isFlying || document.hidden) return;
      if (Date.now() > state.tvNextReadyAt + 7000) {
        if (state.tvQueue.length) processTvQueue();
        else nextTvSummit();
      }
    }, 8000);
  }

  function stopTvMode() {
    if (!state.tvActive) return;
    state.tvActive = false;
    window.removeEventListener('pointermove', wakeTvUi);
    window.removeEventListener('touchstart', wakeTvUi);
    if (state.tvWatchdog) { clearInterval(state.tvWatchdog); state.tvWatchdog = null; }
    if (state.tvHideUiTimer) { clearTimeout(state.tvHideUiTimer); state.tvHideUiTimer = null; }
    if (state.tvClockTimer) { clearInterval(state.tvClockTimer); state.tvClockTimer = null; }
    if (state.tvIdleTimer) { clearTimeout(state.tvIdleTimer); state.tvIdleTimer = null; }
    if (state.tvPollTimer) { clearInterval(state.tvPollTimer); state.tvPollTimer = null; }
    if (state.tvQueueTimer) { clearTimeout(state.tvQueueTimer); state.tvQueueTimer = null; }
    stopTvSweep();
    state.tvStageMap.forEach(function (e) { if (e && e.timer) clearTimeout(e.timer); });
    state.tvStageMap.clear();
    state.tvQueue = [];
    state.focusedKey = null;
    clearTvCallouts();
    applyTvLabelSpotlight(false, null);
    markWorldDirty();
    stopTvAudio();
    stopGlide(true);
    stopOrbit();
    if (state.tvEl) { state.tvEl.remove(); state.tvEl = null; }
    state.tvPktTagEl = null;
    document.body.classList.remove('cs3d-tv', 'cs3d-tv-idle-ui');
  }

  function buildDock(parent) {
    var dock = document.createElement('div');
    dock.className = 'cs3d-dock' + (state.page === 'live' ? ' cs3d-dock-live' : '') + (state.prefs.collapsed ? ' collapsed' : '');
    var liveToggleHtml = (state.page === 'live' || state.page === '3d')
      ? '<label class="cs3d-toggle-row"><span>3D Paket-Arcs</span><input type="checkbox" data-cs3d-arcs ' + (state.prefs.arcsEnabled ? 'checked' : '') + '></label>'
      : '';

    dock.innerHTML =
      '<div class="cs3d-dock-head">' +
        '<span class="cs3d-dock-title">3D Terrain</span>' +
        '<div class="cs3d-head-btns">' +
          '<button type="button" class="cs3d-icon-btn" data-cs3d-collapse title="Steuerung ein-/ausklappen">' + (state.prefs.collapsed ? 'Menü' : '–') + '</button>' +
          '<button type="button" class="cs3d-icon-btn" data-cs3d-exit title="Zurück zur 2D-Karte">2D</button>' +
        '</div>' +
      '</div>' +
      '<div class="cs3d-dock-body">' +
        '<div class="cs3d-row cs3d-search-wrap">' +
          '<input type="search" class="cs3d-search" data-cs3d-search placeholder="Node suchen & umfliegen…">' +
          '<div class="cs3d-search-list" data-cs3d-search-list></div>' +
        '</div>' +
        '<div class="cs3d-los-box" data-cs3d-reach-box></div>' +
        '<div class="cs3d-los-box" data-cs3d-los-box></div>' +
        '<div class="cs3d-actions">' +
          '<button type="button" class="cs3d-btn cs3d-btn-accent" data-cs3d-tv>📺 Panorama TV</button>' +
          '<button type="button" class="cs3d-btn" data-cs3d-tour>Tour</button>' +
          '<button type="button" class="cs3d-btn" data-cs3d-orbit>Orbit</button>' +
        '</div>' +
        '<div class="cs3d-actions">' +
          '<button type="button" class="cs3d-btn" data-cs3d-demo>📡 Mesh Demo</button>' +
        '</div>' +
        '<div class="cs3d-row">' +
          '<div class="cs3d-label"><span>Karte</span></div>' +
          '<div class="cs3d-seg">' +
            '<button type="button" data-cs3d-bm="dark">Dark</button>' +
            '<button type="button" data-cs3d-bm="topo">Topo</button>' +
            '<button type="button" data-cs3d-bm="satellite">Satellit</button>' +
          '</div>' +
        '</div>' +
        liveToggleHtml +
        '<details class="cs3d-more">' +
          '<summary>Erweitert (Licht, Filter, Tilt)</summary>' +
          '<div class="cs3d-more-body">' +
            '<div class="cs3d-row">' +
              '<div class="cs3d-label"><span>Lichtstimmung</span></div>' +
              '<div class="cs3d-seg">' +
                '<button type="button" data-cs3d-mood="day">Tag</button>' +
                '<button type="button" data-cs3d-mood="sunset">Sunset</button>' +
                '<button type="button" data-cs3d-mood="neon">Neon</button>' +
              '</div>' +
            '</div>' +
            '<div class="cs3d-row">' +
              '<div class="cs3d-label"><span>Nodes filtern</span></div>' +
              '<div class="cs3d-seg cs3d-seg-4">' +
                '<button type="button" data-cs3d-role="all">Alle</button>' +
                '<button type="button" data-cs3d-role="repeater">RPT</button>' +
                '<button type="button" data-cs3d-role="companion">Comp</button>' +
                '<button type="button" data-cs3d-role="other">Sonst</button>' +
              '</div>' +
            '</div>' +
            '<div class="cs3d-row">' +
              '<div class="cs3d-label"><span>Neigung (Tilt)</span></div>' +
              '<div class="cs3d-seg">' +
                '<button type="button" data-cs3d-pitch="0">Drauf 0°</button>' +
                '<button type="button" data-cs3d-pitch="50">Schräg 50°</button>' +
                '<button type="button" data-cs3d-pitch="72">Alpin 72°</button>' +
              '</div>' +
            '</div>' +
            '<div class="cs3d-row">' +
              '<div class="cs3d-label"><span>Überhöhung</span><span data-cs3d-ex-val>' + state.prefs.exaggeration.toFixed(2) + '×</span></div>' +
              '<input type="range" class="cs3d-slider" data-cs3d-ex min="1.0" max="2.5" step="0.05" value="' + state.prefs.exaggeration + '">' +
            '</div>' +
            '<label class="cs3d-toggle-row"><span>Node-Namen anzeigen</span><input type="checkbox" data-cs3d-labels ' + (state.prefs.labelsEnabled ? 'checked' : '') + '></label>' +
            '<label class="cs3d-toggle-row"><span>Namensschema prüfen (AT-XX)</span><input type="checkbox" data-cs3d-schema ' + (state.prefs.schemaCheck ? 'checked' : '') + '></label>' +
            '<div class="cs3d-schema-stats" data-cs3d-schema-stats></div>' +
            '<div class="cs3d-row">' +
              '<div class="cs3d-label"><span>Grafik / Performance</span></div>' +
              '<div class="cs3d-seg">' +
                '<button type="button" data-cs3d-qual="high" title="Volle Schärfe & z=14 Gelände (PC)">Hoch</button>' +
                '<button type="button" data-cs3d-qual="medium" title="1.0× Auflösung & z=12 Gelände (Tablet)">Mittel</button>' +
                '<button type="button" data-cs3d-qual="ultra" title="0.65× Auflösung (~5× weniger Pixel) für sehr alte Tablets">Ultra-Perf</button>' +
              '</div>' +
            '</div>' +
            '<button type="button" class="cs3d-btn" data-cs3d-precache>Kärnten-Kacheln cachen (~25 MB)</button>' +
          '</div>' +
        '</details>' +
        '<div class="cs3d-actions">' +
          '<button type="button" class="cs3d-btn" data-cs3d-reset>Nord</button>' +
          '<button type="button" class="cs3d-btn cs3d-btn-primary" data-cs3d-exit>Zurück zu 2D</button>' +
        '</div>' +
        '<div class="cs3d-hint">PC: WASD fliegen · Q/E drehen · R/F Tilt</div>' +
      '</div>';

    dock.querySelector('[data-cs3d-collapse]').addEventListener('click', function () {
      state.prefs.collapsed = !state.prefs.collapsed;
      savePrefs();
      updateDockUi();
    });
    dock.querySelectorAll('[data-cs3d-exit]').forEach(function (btn) { btn.addEventListener('click', deactivate); });
    dock.querySelectorAll('[data-cs3d-bm]').forEach(function (btn) {
      btn.addEventListener('click', function () { switchBasemap(btn.getAttribute('data-cs3d-bm')); });
    });
    dock.querySelectorAll('[data-cs3d-mood]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.prefs.mood = btn.getAttribute('data-cs3d-mood') || 'neon';
        savePrefs();
        updateDockUi();
        applyMood();
      });
    });
    dock.querySelectorAll('[data-cs3d-role]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        state.prefs.roleFilter = btn.getAttribute('data-cs3d-role') || 'all';
        savePrefs();
        updateDockUi();
        updateSource();
      });
    });
    dock.querySelectorAll('[data-cs3d-pitch]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var p = Number(btn.getAttribute('data-cs3d-pitch'));
        if (state.map && isFinite(p)) state.map.easeTo({ pitch: p, duration: 450 });
      });
    });
    dock.querySelector('[data-cs3d-ex]').addEventListener('input', function (e) {
      state.prefs.exaggeration = Number(e.target.value) || 1.0;
      savePrefs();
      updateDockUi();
      applyExaggeration();
    });
    dock.querySelector('[data-cs3d-labels]').addEventListener('change', function (e) {
      state.prefs.labelsEnabled = Boolean(e.target.checked);
      savePrefs();
      applyLabelsVisibility();
    });
    var schemaChk = dock.querySelector('[data-cs3d-schema]');
    if (schemaChk) {
      schemaChk.addEventListener('change', function (e) {
        state.prefs.schemaCheck = Boolean(e.target.checked);
        savePrefs();
        updateSchemaStats();
        updateSource();
      });
    }
    dock.querySelectorAll('[data-cs3d-qual]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var q = btn.getAttribute('data-cs3d-qual') || 'high';
        if (state.prefs.quality === q) return;
        state.prefs.quality = q;
        savePrefs();
        updateDockUi();
        var curPage = state.page || '3d';
        deactivate(true);
        setTimeout(function () { activate(curPage); }, 60);
      });
    });
    var arcsChk = dock.querySelector('[data-cs3d-arcs]');
    if (arcsChk) {
      arcsChk.addEventListener('change', function (e) {
        state.prefs.arcsEnabled = Boolean(e.target.checked);
        savePrefs();
        if (!state.prefs.arcsEnabled) {
          if (state.raf) { cancelAnimationFrame(state.raf); state.raf = null; }
          dropRoutes(state.routes);
          state.routes = [];
          state.pulses = [];
          var src = state.map && state.map.getSource('cs3d-pulses');
          if (src) src.setData({ type: 'FeatureCollection', features: [] });
          if (state.map) state.map.triggerRepaint();
        }
      });
    }
    dock.querySelector('[data-cs3d-tour]').addEventListener('click', function () {
      if (state.tourActive) stopTour();
      else startTour();
    });
    dock.querySelector('[data-cs3d-orbit]').addEventListener('click', function () {
      if (state.orbitActive) stopOrbit();
      else startOrbit();
    });
    dock.querySelector('[data-cs3d-tv]').addEventListener('click', function () {
      if (state.tvActive) stopTvMode();
      else startTvMode();
    });
    dock.querySelector('[data-cs3d-demo]').addEventListener('click', function () {
      state.returnHash = location.hash || '#/3d';
      location.hash = '#/demo';
    });
    dock.querySelector('[data-cs3d-reset]').addEventListener('click', function () {
      stopGlide();
      stopOrbit();
      stopTour();
      if (state.map) state.map.easeTo({ pitch: 70, bearing: 0, duration: 500 });
    });
    var precacheBtn = dock.querySelector('[data-cs3d-precache]');
    if (precacheBtn) {
      precacheBtn.addEventListener('click', function () {
        precacheBtn.disabled = true;
        precacheBtn.textContent = 'Lade Kacheln… 0%';
        preloadCarinthiaTiles(state.prefs.basemap, function (done, total) {
          precacheBtn.textContent = 'Lade Kacheln… ' + Math.round((done / total) * 100) + '%';
        }, function () { return !state.active; }).then(function () {
          try { localStorage.setItem(PRELOAD_KEY, '1'); } catch (_) {}
          precacheBtn.disabled = false;
          precacheBtn.textContent = 'Kärnten-Cache aktualisiert ✓';
          updateTopbar();
        });
      });
    }

    var searchInput = dock.querySelector('[data-cs3d-search]');
    var searchList = dock.querySelector('[data-cs3d-search-list]');
    searchInput.addEventListener('input', function () {
      var q = searchInput.value.trim().toLowerCase();
      if (q.length < 2) { searchList.classList.remove('open'); searchList.innerHTML = ''; return; }
      var hits = [];
      state.nodes.forEach(function (n) {
        var name = String(n.name || '');
        var key = nodeKey(n);
        if (name.toLowerCase().indexOf(q) !== -1 || key.toLowerCase().indexOf(q) !== -1) hits.push(n);
      });
      hits.sort(function (a, b) { return String(a.name || '').localeCompare(String(b.name || '')); });
      hits = hits.slice(0, 8);
      if (!hits.length) { searchList.classList.remove('open'); searchList.innerHTML = ''; return; }
      searchList.innerHTML = '';
      hits.forEach(function (n) {
        var item = document.createElement('button');
        item.type = 'button';
        item.className = 'cs3d-search-item';
        item.innerHTML = '<span>' + escHtml(n.name || nodeKey(n).slice(0, 10)) + '</span><span class="cs3d-search-role">' + escHtml(n.role || '') + '</span>';
        item.addEventListener('click', function () {
          flyToNode(n, false);
          searchList.classList.remove('open');
          searchInput.value = n.name || '';
          if (isMobileViewport()) { state.prefs.collapsed = true; updateDockUi(); }
        });
        searchList.appendChild(item);
      });
      searchList.classList.add('open');
    });

    parent.appendChild(dock);
    state.dock = dock;
    updateDockUi();
    updateOrbitButton();
    updateTourButton();
    updateFlightButton();
    updateDemoButtons();
    updateSchemaStats();
    updateReachBox();
    updateLosBox();
  }

  var mapLibrePromise = null;
  function loadMapLibreAny() {
    if (typeof window.MC_loadMapLibre === 'function') return window.MC_loadMapLibre();
    if (window.maplibregl) return Promise.resolve(window.maplibregl);
    if (mapLibrePromise) return mapLibrePromise;
    mapLibrePromise = new Promise(function (resolve, reject) {
      if (!document.querySelector('link[data-cs3d-ml-css]')) {
        var lnk = document.createElement('link');
        lnk.rel = 'stylesheet';
        lnk.href = 'https://unpkg.com/maplibre-gl@5.2.0/dist/maplibre-gl.css';
        lnk.setAttribute('data-cs3d-ml-css', '1');
        document.head.appendChild(lnk);
      }
      var sc = document.createElement('script');
      sc.src = 'https://unpkg.com/maplibre-gl@5.2.0/dist/maplibre-gl.js';
      sc.async = true;
      sc.onload = function () {
        if (window.maplibregl) resolve(window.maplibregl);
        else reject(new Error('maplibregl global missing'));
      };
      sc.onerror = function () { reject(new Error('Failed to load maplibre-gl from CDN')); };
      document.head.appendChild(sc);
    });
    return mapLibrePromise;
  }

  async function activate(page) {
    if (state.active || !page) return;
    var host = hostFor(page);
    if (!host) {
      if (page === '3d') setTimeout(observe, 200);
      return;
    }

    state.active = true;
    state.page = page;
    state.host = host;
    if (page !== '3d' && host && host.classList) host.classList.add('cs3d-active');
    document.body.classList.add('cs3d-fullscreen');
    document.body.classList.toggle('cs3d-ultra', currentQuality() === 'ultra');

    var stage = document.createElement('div');
    stage.className = 'cs3d-stage';
    document.body.appendChild(stage);
    state.stage = stage;

    var overlay = document.createElement('div');
    overlay.className = 'corescope-3d-map' + (page === 'live' ? ' cs3d-live' : '');
    overlay.setAttribute('aria-label', '3D terrain map');
    stage.appendChild(overlay);
    state.overlay = overlay;

    if (typeof ResizeObserver === 'function') {
      state.resizeObserver = new ResizeObserver(fitOverlay);
      state.resizeObserver.observe(stage);
    }

    buildLoaderUi(stage);
    buildFlightUi(stage);
    buildDock(stage);
    ensurePicker();
    var option = pickerFor(host) && pickerFor(host).querySelector('.cs3d-option');
    if (option) option.setAttribute('aria-pressed', 'true');

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);

    var loaderSkipped = false;
    if (state.loaderEl) {
      var skipBtn = state.loaderEl.querySelector('[data-cs3d-load-skip]');
      if (skipBtn) {
        skipBtn.addEventListener('click', function () {
          loaderSkipped = true;
          hideLoader();
        });
      }
    }

    try {
      setLoaderProgress(12, 'Lade 3D-Engine…');
      var maplibregl = await loadMapLibreAny();
      if (!state.active || overlay !== state.overlay) return;
      state.maplibregl = maplibregl;

      var alreadyCached = false;
      try { alreadyCached = localStorage.getItem(PRELOAD_KEY) === '1'; } catch (_) {}

      // Start background/initial Carinthia tile preload into browser disk cache (30d immutable)
      var preloadPromise = alreadyCached
        ? Promise.resolve()
        : preloadCarinthiaTiles(state.prefs.basemap, function (done, total) {
            if (loaderSkipped) return;
            var pct = 15 + (done / Math.max(1, total)) * 75;
            setLoaderProgress(pct, 'Lade Kärnten-Kacheln in Browser-Cache (' + done + '/' + total + ')…');
          }, function () { return loaderSkipped || !state.active; }).then(function () {
            if (!loaderSkipped && state.active) {
              try { localStorage.setItem(PRELOAD_KEY, '1'); } catch (_) {}
            }
          });

      if (alreadyCached) setLoaderProgress(60, 'Lade 3D-Gelände aus Browser-Cache…');

      var view = defaultCarinthiaView();
      var initialStyle = styleForBasemap(state.prefs.basemap);
      var qual = currentQuality();
      var lowPow = qual !== 'high';

      state.map = new maplibregl.Map({
        container: overlay,
        style: initialStyle,
        center: [view.lng, view.lat],
        zoom: view.zoom,
        pitch: 64,
        bearing: -18,
        maxPitch: 78,
        touchPitch: true,
        touchZoomRotate: true,
        dragRotate: true,
        antialias: !lowPow,
        pixelRatio: targetPixelRatio(),
        fadeDuration: 0,
        maxTileCacheSize: qual === 'ultra' ? 72 : (qual === 'medium' ? 140 : 420),
        refreshExpiredTiles: false,
        attributionControl: true
      });

      var mapLoadedResolve;
      var mapLoadedPromise = new Promise(function (resolve) { mapLoadedResolve = resolve; });

      state.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-left');
      ['dragstart', 'mousedown', 'touchstart', 'wheel'].forEach(function (ev) {
        state.map.on(ev, function () { stopGlide(true, true); stopTvSweep(); stopOrbit(true); stopTour(); });
      });
      state.map.once('style.load', function () { makeLayers(); });
      state.map.on('load', function () {
        fitOverlay();
        makeLayers();
        bindNodeInteractions();
        refreshNodes();
        refreshHealth();
        if (mapLoadedResolve) { mapLoadedResolve(); mapLoadedResolve = null; }
      });
      state.map.on('idle', function () {
        if (!state.isFlying && !state.orbitActive) scheduleElevRefresh(200);
      });
      state.map.on('error', function (event) { console.warn('[corescope-3d] MapLibre error', event && event.error); });
      connectLiveFeed();
      state.refresh = setInterval(function () { refreshNodes(); refreshHealth(); }, REFRESH_MS);

      // Wait until both MapLibre load AND Carinthia tile preload complete (or max 12s / user skip)
      var safetyTimeout = new Promise(function (resolve) { setTimeout(resolve, 12000); });
      await Promise.race([Promise.all([mapLoadedPromise, preloadPromise]), safetyTimeout]);
      if (state.active) {
        setLoaderProgress(100, 'Bereit!');
        refreshElevCache(true);
        hideLoader();
        if (/[?&]tv=1\b/i.test(location.hash || '')) {
          setTimeout(function () { if (state.active && !state.tvActive) startTvMode(); }, 600);
        }
      }
    } catch (error) {
      console.error('[corescope-3d] could not start 3D map', error);
      deactivate();
    }
  }

  function deactivate(fromHashChange) {
    if (!state.active) return;
    var was3dRoute = state.page === '3d';
    window.removeEventListener('keydown', onKeyDown);
    window.removeEventListener('keyup', onKeyUp);
    state.keys = {};
    stopGlide();
    state.focusedKey = null;
    if (state.elevRefreshTimer) { clearTimeout(state.elevRefreshTimer); state.elevRefreshTimer = null; }
    state.elevCache.clear();
    if (state.wasdRaf) { cancelAnimationFrame(state.wasdRaf); state.wasdRaf = null; }
    stopTvMode();
    stopFlight();
    stopDemo();
    stopTour();
    stopOrbit();
    if (state.refresh) clearInterval(state.refresh);
    if (state.resizeObserver) { state.resizeObserver.disconnect(); state.resizeObserver = null; }
    if (state.raf) { cancelAnimationFrame(state.raf); state.raf = null; }
    if (state.popup) { state.popup.remove(); state.popup = null; }
    dropRoutes(state.routes);
    state.routes = [];
    state.pulses = [];
    state.losStart = null;
    state.losResult = null;
    state.reachData = null;
    disconnectLiveFeed();
    if (state.map) { try { state.map.remove(); } catch (_) {} }
    if (state.stage) state.stage.remove();
    document.body.classList.remove('cs3d-fullscreen', 'cs3d-ultra');
    if (state.host && state.page !== '3d') {
      state.host.classList.remove('cs3d-active');
      var option = pickerFor(state.host) && pickerFor(state.host).querySelector('.cs3d-option');
      if (option) option.setAttribute('aria-pressed', 'false');
    }
    state.active = false;
    state.isFlying = false;
    state.terrainEnabled = false;
    state.page = state.host = state.stage = state.overlay = state.dock = state.flightHud = state.flightPad = state.tourHud = state.demoCard = state.loaderEl = state.topbarEl = state.map = state.refresh = null;
    if (was3dRoute && fromHashChange !== true && currentPage() === '3d') {
      location.hash = state.returnHash || '#/live';
    }
    ensurePicker();
  }

  function syncPageTitle() {
    var page = currentPage();
    if (page === '3d') {
      if (document.title !== '3D Geländekarte — CarinthiaMesh') {
        document.title = '3D Geländekarte — CarinthiaMesh';
      }
    } else if (page === 'demo') {
      if (document.title !== 'MeshCore 3D Demo — CarinthiaMesh') {
        document.title = 'MeshCore 3D Demo — CarinthiaMesh';
      }
    }
  }

  function observe() {
    ensureNavbarLink();
    syncPageTitle();
    var page = currentPage();
    if (page === 'demo') {
      if (state.active) deactivate(true);
      if (!window.CS3D_Demo || !window.CS3D_Demo.isOpen()) openIsolatedDemo();
      return;
    }
    if (window.CS3D_Demo && window.CS3D_Demo.isOpen()) {
      window.CS3D_Demo.close(false);
    }
    if (page === '3d') {
      if (!state.active) activate('3d');
      return;
    }
    if (page) ensurePicker();
    if (state.active && (!page || page !== state.page || (state.page !== '3d' && !document.contains(state.host)))) {
      deactivate(true);
    }
  }

  function scheduleObserve() {
    if (!currentPage() && !state.active) return;
    if (state.observeTimer) return;
    state.observeTimer = setTimeout(function () { state.observeTimer = null; observe(); }, 200);
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && state.active && (state.routes.length || state.pulses.length)) startAnimation();
  });

  window.addEventListener('hashchange', function () { syncPageTitle(); setTimeout(observe, 50); });
  var titleEl = document.querySelector('title');
  if (titleEl && typeof MutationObserver === 'function') {
    new MutationObserver(syncPageTitle).observe(titleEl, { childList: true, characterData: true, subtree: true });
  }
  var rootTarget = document.getElementById('app') || document.getElementById('root') || document.body;
  if (rootTarget && typeof MutationObserver === 'function') {
    new MutationObserver(scheduleObserve).observe(rootTarget, { childList: true, subtree: true });
  }

  console.info('[corescope-3d] bridge ' + BRIDGE_VERSION + ' loaded');
  observe();
})();
