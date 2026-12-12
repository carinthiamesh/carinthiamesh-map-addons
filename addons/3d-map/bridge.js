/*
 * CoreScope 3D Terrain Bridge (CarinthiaMesh Edition)
 * Based on dabeani/corescope-3d-map (MIT License).
 * Upgrades:
 *  - Persistent Nginx terrain tile cache support (/addons/3d/terrain/{z}/{x}/{y}.png)
 *  - Debounced DOM observer (zero idle CPU when not on #/map or #/live)
 *  - 30 fps throttled WebGL arc animation + automatic pause when tab is hidden
 *  - Basemap switcher (Dark / Topo / Satellit), live Exaggeration slider & 3D Arcs toggle
 *  - Interactive dark-glass node popups with elevation & direct CoreScope/Health links
 */
(function () {
  'use strict';

  var BRIDGE_VERSION = '2026-12-12.1';
  var TERRAIN_TILES = '/addons/3d/terrain/{z}/{x}/{y}.png';
  var NODE_LIMIT = 2000;
  var REFRESH_MS = 45000;
  var ARC_FRAME_MS = 33; // ~30 fps cap keeps 3D terrain pan/zoom fluid during bursts
  var PREFS_KEY = 'cs3d_prefs_v1';

  var BASEMAPS = {
    dark: {
      label: 'Dark',
      style: 'https://tiles.openfreemap.org/styles/dark'
    },
    topo: {
      label: 'Topo',
      style: {
        version: 8,
        glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
        sources: {
          'cs3d-topo': {
            type: 'raster',
            tiles: [
              'https://a.tile.opentopomap.org/{z}/{x}/{y}.png',
              'https://b.tile.opentopomap.org/{z}/{x}/{y}.png',
              'https://c.tile.opentopomap.org/{z}/{x}/{y}.png'
            ],
            tileSize: 256,
            maxzoom: 16,
            attribution: '© OpenStreetMap, © OpenTopoMap (CC-BY-SA)'
          }
        },
        layers: [{ id: 'cs3d-topo-layer', type: 'raster', source: 'cs3d-topo' }]
      }
    },
    satellite: {
      label: 'Satellit',
      style: {
        version: 8,
        glyphs: 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf',
        sources: {
          'cs3d-sat': {
            type: 'raster',
            tiles: [
              'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
            ],
            tileSize: 256,
            maxzoom: 17,
            attribution: '© Esri, Maxar, Earthstar Geographics'
          }
        },
        layers: [{ id: 'cs3d-sat-layer', type: 'raster', source: 'cs3d-sat' }]
      }
    }
  };

  function loadPrefs() {
    try {
      var raw = localStorage.getItem(PREFS_KEY);
      var p = raw && JSON.parse(raw);
      return {
        basemap: (p && BASEMAPS[p.basemap]) ? p.basemap : 'dark',
        exaggeration: (p && isFinite(p.exaggeration)) ? Math.min(2.5, Math.max(1.0, Number(p.exaggeration))) : 1.35,
        arcsEnabled: (p && typeof p.arcsEnabled === 'boolean') ? p.arcsEnabled : true,
        collapsed: Boolean(p && p.collapsed)
      };
    } catch (_) {
      return { basemap: 'dark', exaggeration: 1.35, arcsEnabled: true, collapsed: false };
    }
  }

  function savePrefs() {
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(state.prefs));
    } catch (_) {}
  }

  var state = {
    active: false,
    page: null,
    host: null,
    overlay: null,
    dock: null,
    map: null,
    popup: null,
    nodes: new Map(),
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
    prefs: loadPrefs()
  };

  var FALLBACK_COLORS = {
    ADVERT: '#22c55e', GRP_TXT: '#3b82f6', TXT_MSG: '#f59e0b', ACK: '#6b7280',
    REQ: '#a855f7', RESPONSE: '#06b6d4', TRACE: '#ec4899', PATH: '#14b8a6',
    ANON_REQ: '#f43f5e', GRP_DATA: '#8b5cf6', MULTIPART: '#0d9488',
    CONTROL: '#b45309', RAW_CUSTOM: '#c026d3'
  };

  var ROLE_COLORS = {
    repeater: '#dc2626',
    companion: '#2563eb',
    room: '#16a34a',
    sensor: '#d97706'
  };

  function escHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function currentPage() {
    var route = (location.hash || '').replace(/^#\/?/, '').split('?')[0].split('/')[0];
    return route === 'map' || route === 'live' ? route : null;
  }

  function hostFor(page) {
    return document.getElementById(page === 'live' ? 'liveMap' : 'leaflet-map');
  }

  function savedView(page) {
    try {
      var raw = localStorage.getItem(page === 'live' ? 'live-map-view' : 'map-view');
      var view = raw && JSON.parse(raw);
      if (view && isFinite(view.lat) && isFinite(view.lng) && isFinite(view.zoom)) return view;
    } catch (_) {}
    return { lat: 46.72, lng: 14.15, zoom: 9 };
  }

  function persistView() {
    if (!state.map || !state.page) return;
    try {
      var c = state.map.getCenter();
      var z = state.map.getZoom();
      localStorage.setItem(
        state.page === 'live' ? 'live-map-view' : 'map-view',
        JSON.stringify({ lat: Number(c.lat.toFixed(5)), lng: Number(c.lng.toFixed(5)), zoom: Number(z.toFixed(2)) })
      );
    } catch (_) {}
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
      else activate(currentPage());
    });
    picker.appendChild(button);

    picker.addEventListener('change', function (event) {
      if (state.active && event.target && event.target.matches('input')) deactivate();
    });
  }

  function ensurePicker() {
    var page = currentPage();
    if (page) addPickerButton(hostFor(page));
  }

  function fitOverlay() {
    var host = state.host, overlay = state.overlay;
    if (!host || !overlay || !overlay.parentElement) return;
    var parentRect = overlay.parentElement.getBoundingClientRect();
    var rect = host.getBoundingClientRect();
    overlay.style.top = (rect.top - parentRect.top + overlay.parentElement.scrollTop) + 'px';
    overlay.style.left = (rect.left - parentRect.left + overlay.parentElement.scrollLeft) + 'px';
    overlay.style.width = rect.width + 'px';
    overlay.style.height = rect.height + 'px';
    if (state.map) { try { state.map.resize(); } catch (_) {} }
  }

  // ---- Live packet routes (3D WebGL arcs) --------------------------------
  var HOP_MS = 520, HOLD_MS = 2400, FADE_MS = 1400, MAX_ROUTES = 64, ARC_STEPS = 22;
  var PULSE_MS = 1100, TRAIL = 2.4, BASE_ALPHA = 0.22;

  function typeColor(name) {
    var colors = window.TYPE_COLORS || FALLBACK_COLORS;
    return colors[name] || FALLBACK_COLORS[name] || '#e5e7eb';
  }

  function hexRgb(hex) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || '').trim());
    return m ? [parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255] : [0.9, 0.9, 0.95];
  }

  function coordinates(node) {
    var lat = Number(node && node.lat);
    var lon = Number(node && (node.lon != null ? node.lon : node.lng));
    return isFinite(lat) && isFinite(lon) && !(lat === 0 && lon === 0) ? [lon, lat] : null;
  }

  function nodeKey(node) {
    return String(node.public_key || node.pubKey || node.key || node.id || '');
  }

  function nodeCoord(pubkey, fallback) {
    var node = pubkey && (state.nodes.get(pubkey) || state.nodes.get(String(pubkey).toLowerCase()));
    return coordinates(node) || coordinates(fallback);
  }

  function packetType(pkt) {
    var payload = (pkt.decoded && pkt.decoded.payload) || {};
    return (pkt.decoded && pkt.decoded.header && pkt.decoded.header.payloadTypeName) || payload.type || 'UNKNOWN';
  }

  function routeFor(pkt) {
    if (!pkt || !window.HopResolver || typeof HopResolver.ready !== 'function' || !HopResolver.ready()) return null;
    var hops, resolved = null;
    try { hops = typeof window.getParsedPath === 'function' ? getParsedPath(pkt) : pkt._parsedPath; } catch (_) { hops = pkt._parsedPath; }
    if (!Array.isArray(hops) || !hops.length) hops = (pkt.decoded && pkt.decoded.path && pkt.decoded.path.hops) || [];
    if (!hops.length) return null;
    try { resolved = typeof window.getResolvedPath === 'function' ? getResolvedPath(pkt) : pkt._parsedResolvedPath; } catch (_) {}
    var payload = (pkt.decoded && pkt.decoded.payload) || {};
    var senderOk = payload.lat != null && payload.lon != null && !(payload.lat === 0 && payload.lon === 0);
    var map;
    try {
      map = resolved && resolved.length === hops.length
        ? HopResolver.resolveFromServer(hops, resolved)
        : HopResolver.resolve(hops, senderOk ? payload.lat : null, senderOk ? payload.lon : null, null, null, null);
    } catch (_) { return null; }
    var coords = [];
    if (payload.pubKey && senderOk) coords.push([Number(payload.lon), Number(payload.lat)]);
    hops.forEach(function (hop) {
      var r = map && map[hop];
      if (!r || !r.pubkey || r.unreliable) return;
      var cand = (r.candidates || []).filter(function (c) { return c.pubkey === r.pubkey; })[0];
      var c = nodeCoord(r.pubkey, cand);
      if (!c) return;
      var last = coords[coords.length - 1];
      if (!last || last[0] !== c[0] || last[1] !== c[1]) coords.push(c);
    });
    if (coords.length < 2) return null;
    var typeName = packetType(pkt);
    return { coords: coords, hex: typeColor(typeName), key: (pkt.hash || pkt.id || '') + '|' + hops.join(',') };
  }

  function addPulse(coord, hex) {
    if (!state.prefs.arcsEnabled || document.hidden) return;
    state.pulses.push({ coord: coord, hex: hex, born: performance.now() });
    if (state.pulses.length > 120) state.pulses.splice(0, state.pulses.length - 120);
    startAnimation();
  }

  function senderPulse(pkt) {
    var payload = (pkt && pkt.decoded && pkt.decoded.payload) || {};
    var c = coordinates(payload);
    if (c) addPulse(c, typeColor(packetType(pkt)));
  }

  function addRoute(pkt) {
    if (!state.prefs.arcsEnabled || document.hidden) return false;
    var route = routeFor(pkt);
    if (!route) { senderPulse(pkt); return false; }
    var now = performance.now();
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

  function groundElevation(lngLat) {
    try {
      var e = state.map && state.map.queryTerrainElevation(lngLat);
      return isFinite(e) && e != null ? e : 0;
    } catch (_) { return 0; }
  }

  function haversine(a, b) {
    var R = 6371000, toRad = Math.PI / 180;
    var dLat = (b[1] - a[1]) * toRad, dLon = (b[0] - a[0]) * toRad;
    var h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(a[1] * toRad) * Math.cos(b[1] * toRad) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
  }

  function buildArcGeometry(route) {
    var MC = state.maplibregl.MercatorCoordinate;
    var pts = [], coords = route.coords;
    var ground = coords.map(function (c) { return groundElevation(c) + 25; });
    for (var s = 0; s < coords.length - 1; s++) {
      var a = coords[s], b = coords[s + 1];
      var height = Math.max(350, Math.min(9000, haversine(a, b) * 0.16));
      for (var i = s === 0 ? 0 : 1; i <= ARC_STEPS; i++) {
        var t = i / ARC_STEPS;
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
    route.vertexCount = pts.length * 2;
    route.segments = coords.length - 1;
  }

  function translated(m, o) {
    var r = Array.prototype.slice.call(m);
    for (var i = 0; i < 4; i++) r[12 + i] = m[i] * o[0] + m[4 + i] * o[1] + m[8 + i] * o[2] + m[12 + i];
    return new Float32Array(r);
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

  function compile(gl, type, source) {
    var shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  function routeTiming(r, now) {
    var travel = HOP_MS * r.segments, age = now - r.born;
    var head = Math.min(r.segments, (age / travel) * r.segments);
    var opacity = age < travel + HOLD_MS ? 1 : Math.max(0, 1 - (age - travel - HOLD_MS) / FADE_MS);
    return { head: head, opacity: opacity, done: age > travel + HOLD_MS + FADE_MS };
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
      var ratio = Math.min(window.devicePixelRatio || 1, 2);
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
        gl.blendFunc(gl.ONE, gl.ONE);
        gl.uniform1f(u.u_width, 7.0 * ratio);
        gl.uniform1f(u.u_opacity, 0.52 * t.opacity);
        gl.uniform1f(u.u_base, BASE_ALPHA * 0.8);
        gl.uniform1f(u.u_core, 0.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, r.vertexCount);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1f(u.u_width, 1.7 * ratio);
        gl.uniform1f(u.u_opacity, t.opacity);
        gl.uniform1f(u.u_base, BASE_ALPHA * 1.6);
        gl.uniform1f(u.u_core, 1.0);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, r.vertexCount);
      });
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

  function startAnimation() {
    if (!state.raf && state.map && state.prefs.arcsEnabled && !document.hidden) {
      state.raf = requestAnimationFrame(tick);
    }
  }

  function tick(ts) {
    state.raf = null;
    if (!state.map || !state.prefs.arcsEnabled || document.hidden) return;
    if (ts - state.lastArcFrame < ARC_FRAME_MS) {
      state.raf = requestAnimationFrame(tick);
      return;
    }
    state.lastArcFrame = ts;

    var now = performance.now(), finished = [];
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

    var src = state.map.getSource('cs3d-pulses');
    if (src) src.setData(pulseFeatures(now));
    state.map.triggerRepaint();

    if (state.routes.length || state.pulses.length) {
      state.raf = requestAnimationFrame(tick);
    } else if (src) {
      src.setData({ type: 'FeatureCollection', features: [] });
    }
  }

  function makeRouteLayers() {
    if (!state.map.getSource('cs3d-pulses')) {
      state.map.addSource('cs3d-pulses', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    }
    if (!state.map.getLayer('cs3d-pulse-rings')) {
      state.map.addLayer({
        id: 'cs3d-pulse-rings',
        type: 'circle',
        source: 'cs3d-pulses',
        paint: {
          'circle-pitch-alignment': 'map',
          'circle-radius': ['get', 'r'],
          'circle-color': ['get', 'color'],
          'circle-opacity': ['*', 0.18, ['get', 'o']],
          'circle-stroke-color': ['get', 'color'],
          'circle-stroke-width': 2,
          'circle-stroke-opacity': ['get', 'o'],
          'circle-blur': 0.15
        }
      });
    }
    if (!state.map.getLayer('cs3d-pulse-cores')) {
      state.map.addLayer({
        id: 'cs3d-pulse-cores',
        type: 'circle',
        source: 'cs3d-pulses',
        paint: {
          'circle-radius': 7,
          'circle-color': '#ffffff',
          'circle-opacity': ['get', 'core'],
          'circle-blur': 0.8
        }
      });
    }
  }

  function addArcLayer() {
    if (state.map.getLayer('cs3d-arcs')) return;
    try { state.map.addLayer(arcLayer); }
    catch (error) { console.warn('[corescope-3d] 3D arc layer unavailable', error); }
  }

  function featureCollection() {
    var features = [];
    state.nodes.forEach(function (node) {
      var coord = coordinates(node);
      if (!coord) return;
      features.push({
        type: 'Feature',
        geometry: { type: 'Point', coordinates: coord },
        properties: {
          key: nodeKey(node),
          name: String(node.name || nodeKey(node).slice(0, 10)),
          role: String(node.role || 'unknown').toLowerCase()
        }
      });
    });
    return { type: 'FeatureCollection', features: features };
  }

  function updateSource() {
    if (!state.map || !state.map.getSource('cs3d-nodes')) return;
    state.map.getSource('cs3d-nodes').setData(featureCollection());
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
      if (state.page === 'live' && state.map) {
        try { addRoute(message.data); } catch (error) { console.warn('[corescope-3d] route render failed', error); }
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

  function applyExaggeration() {
    if (!state.map || !state.terrainEnabled) return;
    try {
      state.map.setTerrain({ source: 'cs3d-terrain', exaggeration: state.prefs.exaggeration });
    } catch (_) {}
  }

  function bindNodeInteractions() {
    if (!state.map) return;
    state.map.on('mouseenter', 'cs3d-node-circles', function () {
      state.map.getCanvas().style.cursor = 'pointer';
    });
    state.map.on('mouseleave', 'cs3d-node-circles', function () {
      state.map.getCanvas().style.cursor = '';
    });
    state.map.on('click', 'cs3d-node-circles', function (e) {
      var feat = e.features && e.features[0];
      if (!feat || !feat.properties) return;
      var props = feat.properties;
      var coord = feat.geometry && feat.geometry.coordinates;
      if (!coord) return;
      var elev = Math.round(groundElevation(coord));
      var roleColor = ROLE_COLORS[props.role] || '#8b5cf6';
      var shortKey = String(props.key || '').slice(0, 12);
      var healthBtn = props.role === 'repeater'
        ? '<a class="cs3d-pop-link" href="#/health/' + encodeURIComponent(props.key) + '">Health →</a>'
        : '';

      var html =
        '<div class="cs3d-pop-title">' + escHtml(props.name) + '</div>' +
        '<span class="cs3d-pop-badge" style="background:' + roleColor + '33;color:#fff;border:1px solid ' + roleColor + ';">' + escHtml(props.role) + '</span>' +
        '<div class="cs3d-pop-meta">' +
          escHtml(shortKey) + '…<br>' +
          Number(coord[1]).toFixed(4) + ', ' + Number(coord[0]).toFixed(4) +
          (elev > 0 ? (' · ~' + elev + ' m') : '') +
        '</div>' +
        '<div class="cs3d-pop-links">' +
          '<a class="cs3d-pop-link" href="#/nodes/' + encodeURIComponent(props.key) + '">Details →</a>' +
          healthBtn +
        '</div>';

      if (state.popup) state.popup.remove();
      state.popup = new state.maplibregl.Popup({ closeButton: true, maxWidth: '260px', offset: 10 })
        .setLngLat(coord)
        .setHTML(html)
        .addTo(state.map);
    });
  }

  function makeLayers() {
    state.terrainEnabled = false;

    if (typeof state.map.setSky === 'function') {
      try {
        state.map.setSky({
          'sky-color': '#120c2b',
          'sky-horizon-blend': 0.45,
          'horizon-color': '#2b1e5a',
          'horizon-fog-blend': 0.5,
          'fog-color': '#181136',
          'fog-ground-blend': 0.35
        });
      } catch (_) {}
    }

    if (!state.map.getSource('cs3d-terrain')) {
      state.map.addSource('cs3d-terrain', {
        type: 'raster-dem',
        tiles: [TERRAIN_TILES],
        tileSize: 256,
        minzoom: 0,
        maxzoom: 14,
        encoding: 'terrarium'
      });
    }
    if (!state.map.getLayer('cs3d-hillshade')) {
      state.map.addLayer({
        id: 'cs3d-hillshade',
        type: 'hillshade',
        source: 'cs3d-terrain',
        paint: { 'hillshade-exaggeration': state.prefs.basemap === 'dark' ? 0.48 : 0.28 }
      });
    }

    var onTerrainSource = function (event) {
      if (state.terrainEnabled || !event || event.sourceId !== 'cs3d-terrain' || !event.isSourceLoaded) return;
      state.terrainEnabled = true;
      state.map.off('sourcedata', onTerrainSource);
      try {
        state.map.setTerrain({ source: 'cs3d-terrain', exaggeration: state.prefs.exaggeration });
      } catch (error) {
        console.warn('[corescope-3d] terrain unavailable; keeping 2D basemap', error);
      }
    };
    state.map.on('sourcedata', onTerrainSource);

    makeRouteLayers();

    if (!state.map.getSource('cs3d-nodes')) {
      state.map.addSource('cs3d-nodes', { type: 'geojson', data: featureCollection() });
    }
    if (!state.map.getLayer('cs3d-node-circles')) {
      state.map.addLayer({
        id: 'cs3d-node-circles',
        type: 'circle',
        source: 'cs3d-nodes',
        paint: {
          'circle-radius': ['interpolate', ['linear'], ['zoom'], 6, 4.5, 11, 6.5, 14, 8],
          'circle-color': ['match', ['get', 'role'], 'repeater', '#dc2626', 'companion', '#2563eb', 'room', '#16a34a', 'sensor', '#d97706', '#8b5cf6'],
          'circle-stroke-color': '#ffffff',
          'circle-stroke-width': 1.5
        }
      });
    }
    if (!state.map.getLayer('cs3d-node-labels')) {
      state.map.addLayer({
        id: 'cs3d-node-labels',
        type: 'symbol',
        source: 'cs3d-nodes',
        minzoom: 8,
        layout: {
          'text-field': ['get', 'name'],
          'text-size': 12,
          'text-offset': [0, 1.1],
          'text-anchor': 'top',
          'text-allow-overlap': false
        },
        paint: {
          'text-color': '#ffffff',
          'text-halo-color': '#0f0a24',
          'text-halo-width': 1.6
        }
      });
    }
    addArcLayer();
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
    state.map.setStyle(BASEMAPS[key].style);
  }

  function updateDockUi() {
    if (!state.dock) return;
    state.dock.classList.toggle('collapsed', Boolean(state.prefs.collapsed));
    var toggleBtn = state.dock.querySelector('[data-cs3d-collapse]');
    if (toggleBtn) toggleBtn.textContent = state.prefs.collapsed ? '+' : '–';
    state.dock.querySelectorAll('[data-cs3d-bm]').forEach(function (btn) {
      btn.classList.toggle('active', btn.getAttribute('data-cs3d-bm') === state.prefs.basemap);
    });
    var exVal = state.dock.querySelector('[data-cs3d-ex-val]');
    if (exVal) exVal.textContent = state.prefs.exaggeration.toFixed(2) + '×';
  }

  function buildDock(parent) {
    var dock = document.createElement('div');
    dock.className = 'cs3d-dock' + (state.prefs.collapsed ? ' collapsed' : '');
    var liveToggleHtml = state.page === 'live'
      ? '<label class="cs3d-toggle-row"><span>3D Paket-Arcs</span><input type="checkbox" data-cs3d-arcs ' + (state.prefs.arcsEnabled ? 'checked' : '') + '></label>'
      : '';

    dock.innerHTML =
      '<div class="cs3d-dock-head">' +
        '<span class="cs3d-dock-title">3D Terrain</span>' +
        '<div class="cs3d-head-btns">' +
          '<button type="button" class="cs3d-icon-btn" data-cs3d-collapse title="Ein-/Ausklappen">' + (state.prefs.collapsed ? '+' : '–') + '</button>' +
          '<button type="button" class="cs3d-icon-btn" data-cs3d-exit title="Zurück zur 2D-Karte">2D</button>' +
        '</div>' +
      '</div>' +
      '<div class="cs3d-dock-body">' +
        '<div class="cs3d-row">' +
          '<div class="cs3d-label"><span>Karte</span></div>' +
          '<div class="cs3d-seg">' +
            '<button type="button" data-cs3d-bm="dark">Dark</button>' +
            '<button type="button" data-cs3d-bm="topo">Topo</button>' +
            '<button type="button" data-cs3d-bm="satellite">Satellit</button>' +
          '</div>' +
        '</div>' +
        '<div class="cs3d-row">' +
          '<div class="cs3d-label"><span>Überhöhung</span><span data-cs3d-ex-val>' + state.prefs.exaggeration.toFixed(2) + '×</span></div>' +
          '<input type="range" class="cs3d-slider" data-cs3d-ex min="1.0" max="2.5" step="0.05" value="' + state.prefs.exaggeration + '">' +
        '</div>' +
        liveToggleHtml +
        '<div class="cs3d-actions">' +
          '<button type="button" class="cs3d-btn" data-cs3d-reset>3D-Ansicht</button>' +
          '<button type="button" class="cs3d-btn cs3d-btn-primary" data-cs3d-exit>Zurück zu 2D</button>' +
        '</div>' +
      '</div>';

    dock.querySelector('[data-cs3d-collapse]').addEventListener('click', function () {
      state.prefs.collapsed = !state.prefs.collapsed;
      savePrefs();
      updateDockUi();
    });

    dock.querySelectorAll('[data-cs3d-exit]').forEach(function (btn) {
      btn.addEventListener('click', deactivate);
    });

    dock.querySelectorAll('[data-cs3d-bm]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchBasemap(btn.getAttribute('data-cs3d-bm'));
      });
    });

    dock.querySelector('[data-cs3d-ex]').addEventListener('input', function (e) {
      state.prefs.exaggeration = Number(e.target.value) || 1.35;
      savePrefs();
      updateDockUi();
      applyExaggeration();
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

    dock.querySelector('[data-cs3d-reset]').addEventListener('click', function () {
      if (state.map) {
        state.map.easeTo({ pitch: 58, bearing: -18, duration: 500 });
      }
    });

    parent.appendChild(dock);
    state.dock = dock;
    updateDockUi();
  }

  async function activate(page) {
    if (state.active || !page) return;
    var host = hostFor(page);
    if (!host || typeof window.MC_loadMapLibre !== 'function') {
      console.warn('[corescope-3d] CoreScope MapLibre loader or map container is unavailable');
      return;
    }

    state.active = true;
    state.page = page;
    state.host = host;
    host.classList.add('cs3d-active');

    var overlay = document.createElement('div');
    overlay.className = 'corescope-3d-map';
    overlay.setAttribute('aria-label', '3D terrain map');
    host.parentElement.appendChild(overlay);
    state.overlay = overlay;

    if (getComputedStyle(host.parentElement).position === 'static') {
      host.parentElement.style.position = 'relative';
    }
    fitOverlay();

    if (typeof ResizeObserver === 'function') {
      state.resizeObserver = new ResizeObserver(fitOverlay);
      state.resizeObserver.observe(host);
    }

    buildDock(overlay.parentElement);
    ensurePicker();
    var option = pickerFor(host) && pickerFor(host).querySelector('.cs3d-option');
    if (option) option.setAttribute('aria-pressed', 'true');

    try {
      var maplibregl = await window.MC_loadMapLibre();
      if (!state.active || overlay !== state.overlay) return;
      state.maplibregl = maplibregl;
      var view = savedView(page);
      var initialStyle = (BASEMAPS[state.prefs.basemap] || BASEMAPS.dark).style;

      state.map = new maplibregl.Map({
        container: overlay,
        style: initialStyle,
        center: [view.lng, view.lat],
        zoom: view.zoom,
        pitch: 58,
        bearing: -18,
        maxPitch: 85,
        pixelRatio: Math.min(window.devicePixelRatio || 1, 2),
        fadeDuration: 0,
        maxTileCacheSize: 256,
        refreshExpiredTiles: false,
        attributionControl: true
      });

      state.map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), 'bottom-left');
      state.map.on('load', function () {
        fitOverlay();
        makeLayers();
        bindNodeInteractions();
        refreshNodes();
      });
      state.map.on('moveend', persistView);
      state.map.on('error', function (event) { console.warn('[corescope-3d] MapLibre error', event && event.error); });
      connectLiveFeed();
      state.refresh = setInterval(refreshNodes, REFRESH_MS);
    } catch (error) {
      console.error('[corescope-3d] could not start 3D map', error);
      deactivate();
    }
  }

  function deactivate() {
    if (!state.active) return;
    persistView();
    if (state.refresh) clearInterval(state.refresh);
    if (state.resizeObserver) { state.resizeObserver.disconnect(); state.resizeObserver = null; }
    if (state.raf) { cancelAnimationFrame(state.raf); state.raf = null; }
    if (state.popup) { state.popup.remove(); state.popup = null; }
    dropRoutes(state.routes);
    state.routes = [];
    state.pulses = [];
    disconnectLiveFeed();
    if (state.map) { try { state.map.remove(); } catch (_) {} }
    if (state.overlay) state.overlay.remove();
    if (state.dock) state.dock.remove();
    if (state.host) {
      state.host.classList.remove('cs3d-active');
      var option = pickerFor(state.host) && pickerFor(state.host).querySelector('.cs3d-option');
      if (option) option.setAttribute('aria-pressed', 'false');
    }
    state.active = false;
    state.terrainEnabled = false;
    state.page = state.host = state.overlay = state.dock = state.map = state.refresh = null;
  }

  function observe() {
    var page = currentPage();
    if (page) {
      ensurePicker();
    }
    if (state.active && (!page || page !== state.page || !document.contains(state.host))) {
      deactivate();
    }
  }

  function scheduleObserve() {
    if (!currentPage() && !state.active) return;
    if (state.observeTimer) return;
    state.observeTimer = setTimeout(function () {
      state.observeTimer = null;
      observe();
    }, 200);
  }

  document.addEventListener('visibilitychange', function () {
    if (!document.hidden && state.active && (state.routes.length || state.pulses.length)) {
      startAnimation();
    }
  });

  window.addEventListener('hashchange', function () { setTimeout(observe, 50); });
  var rootTarget = document.getElementById('app') || document.getElementById('root') || document.body;
  if (rootTarget && typeof MutationObserver === 'function') {
    new MutationObserver(scheduleObserve).observe(rootTarget, { childList: true, subtree: true });
  }

  console.info('[corescope-3d] bridge ' + BRIDGE_VERSION + ' loaded');
  observe();
})();
