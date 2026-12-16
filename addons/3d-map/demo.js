/*
 * CarinthiaMesh Interactive 3D MeshCore Explainer Diorama
 * Completely isolated, zero-dependency WebGL low-poly Alpine 3D world.
 * Accessible directly via https://map.carinthiamesh.com/#/demo or from the 3D map.
 */
(function () {
  'use strict';

  var DEMO_VERSION = '2026-12-16.1';

  // ---- Minimal 4x4 Matrix Math -------------------------------------------
  function mat4Perspective(fovRad, aspect, near, far) {
    var f = 1.0 / Math.tan(fovRad / 2);
    var nf = 1 / (near - far);
    return new Float32Array([
      f / aspect, 0, 0, 0,
      0, f, 0, 0,
      0, 0, (far + near) * nf, -1,
      0, 0, (2 * far * near) * nf, 0
    ]);
  }

  function mat4LookAt(eye, target, up) {
    var zx = eye[0] - target[0], zy = eye[1] - target[1], zz = eye[2] - target[2];
    var zl = Math.hypot(zx, zy, zz) || 1;
    zx /= zl; zy /= zl; zz /= zl;
    var xx = up[1] * zz - up[2] * zy;
    var xy = up[2] * zx - up[0] * zz;
    var xz = up[0] * zy - up[1] * zx;
    var xl = Math.hypot(xx, xy, xz) || 1;
    xx /= xl; xy /= xl; xz /= xl;
    var yx = zy * xz - zz * xy;
    var yy = zz * xx - zx * xz;
    var yz = zx * xy - zy * xx;
    return new Float32Array([
      xx, yx, zx, 0,
      xy, yy, zy, 0,
      xz, yz, zz, 0,
      -(xx * eye[0] + xy * eye[1] + xz * eye[2]),
      -(yx * eye[0] + yy * eye[1] + yz * eye[2]),
      -(zx * eye[0] + zy * eye[1] + zz * eye[2]),
      1
    ]);
  }

  function mat4Mul(a, b) {
    var out = new Float32Array(16);
    for (var c = 0; c < 4; c++) {
      for (var r = 0; r < 4; r++) {
        out[c * 4 + r] =
          a[0 * 4 + r] * b[c * 4 + 0] +
          a[1 * 4 + r] * b[c * 4 + 1] +
          a[2 * 4 + r] * b[c * 4 + 2] +
          a[3 * 4 + r] * b[c * 4 + 3];
      }
    }
    return out;
  }

  function projectToScreen(mvp, p, w, h) {
    var x = p[0], y = p[1], z = p[2];
    var cx = mvp[0] * x + mvp[4] * y + mvp[8] * z + mvp[12];
    var cy = mvp[1] * x + mvp[5] * y + mvp[9] * z + mvp[13];
    var cw = mvp[3] * x + mvp[7] * y + mvp[11] * z + mvp[15];
    if (cw <= 0.05) return null;
    return {
      x: (cx / cw * 0.5 + 0.5) * w,
      y: (1 - (cy / cw * 0.5 + 0.5)) * h,
      depth: cw
    };
  }

  // ---- Alpine Diorama Heightfield ----------------------------------------
  // World coordinates: X in [-16, 16], Z in [-11, 11], Y = elevation [0..5.2]
  function gauss(x, z, cx, cz, rx, rz, h) {
    var dx = (x - cx) / rx;
    var dz = (z - cz) / rz;
    return h * Math.exp(-(dx * dx + dz * dz));
  }

  function terrainHeight(x, z) {
    var h = 0.32;
    // Main central mountain wall separating West Valley (Alice/Lukas) & East Valley (Bob)
    h += gauss(x, z, -0.6, -2.0, 2.7, 3.8, 3.85); // Gipfel Nord (Repeater 1)
    h += gauss(x, z, -1.2, 4.4, 2.9, 3.4, 3.35);  // Gipfel Sued (Repeater 2)
    h += gauss(x, z, -0.8, 1.1, 1.9, 2.4, 2.35);  // Saddle ridge blocking Alice->Bob directly!

    // Second mountain massif separating East Valley (Bob) & Far Valley (Sarah)
    h += gauss(x, z, 7.6, -1.2, 2.6, 4.4, 4.25);  // Gipfel Ost (Repeater 3)
    h += gauss(x, z, 7.8, 5.2, 2.8, 3.2, 2.75);

    // Scenic backdrop peaks on northern & western rim
    h += gauss(x, z, -10.5, -7.8, 4.2, 2.8, 3.4);
    h += gauss(x, z, 3.4, -8.5, 4.5, 2.6, 3.1);
    h += gauss(x, z, 13.0, -7.2, 3.6, 3.0, 2.9);

    // Carve gentle valley bowls
    h -= gauss(x, z, -8.5, 1.2, 4.4, 4.0, 0.30);  // West Valley (Lake + Alice + Lukas)
    h -= gauss(x, z, 3.6, 1.4, 2.8, 3.6, 0.22);   // East Valley (Bob)
    h -= gauss(x, z, 12.2, 2.2, 2.8, 3.8, 0.22);  // Far Valley (Sarah)

    // Subtle alpine crags (deterministic low-poly facets)
    var crag = Math.sin(x * 0.72 + z * 0.41) * Math.cos(z * 0.65 - x * 0.25) * 0.14;
    h += crag * Math.min(1, Math.max(0, (h - 0.5) / 2.2));

    // Lake basin in West Valley
    var lakeDist = Math.hypot((x + 8.6) / 2.6, (z - 1.1) / 1.8);
    if (lakeDist < 1.0) {
      h = Math.min(h, 0.18);
    }
    return Math.max(0.18, h);
  }

  function isLake(x, z) {
    return Math.hypot((x + 8.6) / 2.6, (z - 1.1) / 1.8) < 0.96;
  }

  // ---- Demo World Entities -----------------------------------------------
  var WORLD_NODES = [
    { id: 'alice', name: 'Alice', sub: 'Tal West', role: 'user', x: -11.4, z: 2.2, color: [0.22, 0.74, 0.97] },
    { id: 'lukas', name: 'Lukas', sub: 'Tal West', role: 'user', x: -6.2, z: 3.1, color: [0.22, 0.85, 0.62] },
    { id: 'bob',   name: 'Bob',   sub: 'Tal Ost',  role: 'user', x: 3.7,  z: 2.1, color: [0.98, 0.65, 0.18] },
    { id: 'sarah', name: 'Sarah', sub: 'Fernes Tal', role: 'user', x: 12.2, z: 2.4, color: [0.94, 0.45, 0.72] },
    { id: 'rpt1',  name: 'Gipfel-RPT 1', sub: 'Nordgipfel', role: 'repeater', x: -0.6, z: -2.0, color: [0.13, 0.92, 0.50] },
    { id: 'rpt2',  name: 'Gipfel-RPT 2', sub: 'Südgipfel',  role: 'repeater', x: -1.2, z: 4.4,  color: [0.65, 0.42, 0.98] },
    { id: 'rpt3',  name: 'Gipfel-RPT 3', sub: 'Ostgipfel',  role: 'repeater', x: 7.6,  z: -1.2, color: [0.13, 0.85, 0.95] }
  ];

  function nodePos(n) {
    var y = terrainHeight(n.x, n.z);
    var mastH = n.role === 'repeater' ? 1.55 : 0.78;
    return [n.x, y + mastH, n.z];
  }

  function getNode(id) {
    for (var i = 0; i < WORLD_NODES.length; i++) {
      if (WORLD_NODES[i].id === id) return WORLD_NODES[i];
    }
    return null;
  }

  // Real 3D Line-of-Sight check against our diorama terrain heightfield!
  function checkLos(aId, bId) {
    var na = getNode(aId), nb = getNode(bId);
    if (!na || !nb) return { clear: false, hitPos: [0, 2, 0] };
    var pA = nodePos(na), pB = nodePos(nb);
    var steps = 40;
    for (var i = 1; i < steps; i++) {
      var t = i / steps;
      var x = pA[0] + (pB[0] - pA[0]) * t;
      var y = pA[1] + (pB[1] - pA[1]) * t;
      var z = pA[2] + (pB[2] - pA[2]) * t;
      var g = terrainHeight(x, z);
      if (g > y - 0.06) {
        return { clear: false, hitPos: [x, g + 0.12, z], hitT: t };
      }
    }
    return { clear: true, hitPos: null, hitT: 1 };
  }

  // BFS shortest path through enabled repeaters (or direct if clear LOS)
  function findMeshPath(fromId, toId, enabledRpts) {
    if (fromId === toId) return [fromId];
    if (checkLos(fromId, toId).clear) return [fromId, toId];
    var activeIds = [fromId, toId];
    WORLD_NODES.forEach(function (n) {
      if (n.role === 'repeater' && enabledRpts[n.id]) activeIds.push(n.id);
    });
    var queue = [[fromId]];
    var seen = {};
    seen[fromId] = true;
    while (queue.length) {
      var path = queue.shift();
      var cur = path[path.length - 1];
      for (var i = 0; i < activeIds.length; i++) {
        var nxt = activeIds[i];
        if (seen[nxt]) continue;
        if (checkLos(cur, nxt).clear) {
          var nextPath = path.concat([nxt]);
          if (nxt === toId) return nextPath;
          if (nxt !== fromId) {
            seen[nxt] = true;
            queue.push(nextPath);
          }
        }
      }
    }
    return null;
  }

  // ---- Geometry Builders (Flat-shaded [x,y,z, nx,ny,nz, r,g,b,a]) ---------
  function pushFlatTri(out, a, b, c, rgba) {
    var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2];
    var vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    var nx = uy * vz - uz * vy;
    var ny = uz * vx - ux * vz;
    var nz = ux * vy - uy * vx;
    var l = Math.hypot(nx, ny, nz) || 1;
    nx /= l; ny /= l; nz /= l;
    var pts = [a, b, c];
    for (var i = 0; i < 3; i++) {
      out.push(pts[i][0], pts[i][1], pts[i][2], nx, ny, nz, rgba[0], rgba[1], rgba[2], rgba[3]);
    }
  }

  function pushQuad(out, a, b, c, d, rgba) {
    pushFlatTri(out, a, b, c, rgba);
    pushFlatTri(out, a, c, d, rgba);
  }

  function terrainColor(x, z, h) {
    if (isLake(x, z)) return [0.10, 0.45, 0.78, 1.0];
    if (h > 3.15) return [0.90, 0.93, 0.98, 1.0]; // Snow peaks
    if (h > 2.25) return [0.46, 0.49, 0.56, 1.0]; // Alpine rock
    if (h > 1.25) return [0.22, 0.42, 0.27, 1.0]; // Pine forest
    if (h > 0.48) return [0.26, 0.54, 0.30, 1.0]; // Alpine meadow
    return [0.30, 0.58, 0.32, 1.0];               // Valley grass
  }

  function buildTerrainMesh() {
    var out = [];
    var nx = 56, nz = 40;
    var x0 = -16, x1 = 16, z0 = -11, z1 = 11;
    var dx = (x1 - x0) / nx, dz = (z1 - z0) / nz;
    var grid = [];
    for (var ix = 0; ix <= nx; ix++) {
      grid[ix] = [];
      for (var iz = 0; iz <= nz; iz++) {
        var x = x0 + ix * dx;
        var z = z0 + iz * dz;
        grid[ix][iz] = [x, terrainHeight(x, z), z];
      }
    }

    for (var i = 0; i < nx; i++) {
      for (var j = 0; j < nz; j++) {
        var p00 = grid[i][j], p10 = grid[i + 1][j];
        var p01 = grid[i][j + 1], p11 = grid[i + 1][j + 1];
        var mx1 = (p00[0] + p10[0] + p11[0]) / 3;
        var mz1 = (p00[2] + p10[2] + p11[2]) / 3;
        var mh1 = (p00[1] + p10[1] + p11[1]) / 3;
        var c1 = terrainColor(mx1, mz1, mh1);
        pushFlatTri(out, p00, p01, p11, c1);

        var mx2 = (p00[0] + p11[0] + p10[0]) / 3;
        var mz2 = (p00[2] + p11[2] + p10[2]) / 3;
        var mh2 = (p00[1] + p11[1] + p10[1]) / 3;
        var c2 = terrainColor(mx2, mz2, mh2);
        pushFlatTri(out, p00, p11, p10, c2);
      }
    }

    // Diorama slab side skirts (gives it that crisp floating 3D tabletop-island look!)
    var baseY = -1.6;
    var skirtCol = [0.16, 0.17, 0.24, 1.0];
    for (var ix2 = 0; ix2 < nx; ix2++) {
      var fa = grid[ix2][nz], fb = grid[ix2 + 1][nz];
      pushQuad(out, fa, [fa[0], baseY, fa[2]], [fb[0], baseY, fb[2]], fb, skirtCol);
      var ba = grid[ix2 + 1][0], bb = grid[ix2][0];
      pushQuad(out, ba, [ba[0], baseY, ba[2]], [bb[0], baseY, bb[2]], bb, skirtCol);
    }
    for (var iz2 = 0; iz2 < nz; iz2++) {
      var la = grid[0][iz2], lb = grid[0][iz2 + 1];
      pushQuad(out, la, [la[0], baseY, la[2]], [lb[0], baseY, lb[2]], lb, skirtCol);
      var ra = grid[nx][iz2 + 1], rb = grid[nx][iz2];
      pushQuad(out, ra, [ra[0], baseY, ra[2]], [rb[0], baseY, rb[2]], rb, skirtCol);
    }
    return new Float32Array(out);
  }

  function pushBox(out, cx, cy, cz, sx, sy, sz, rgba) {
    var x0 = cx - sx / 2, x1 = cx + sx / 2;
    var y0 = cy, y1 = cy + sy;
    var z0 = cz - sz / 2, z1 = cz + sz / 2;
    pushQuad(out, [x0, y1, z1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], rgba); // Front
    pushQuad(out, [x1, y1, z0], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], rgba); // Back
    pushQuad(out, [x0, y1, z0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], rgba); // Left
    pushQuad(out, [x1, y1, z1], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], rgba); // Right
    pushQuad(out, [x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], rgba); // Top
  }

  function pushHouse(out, x, y, z, accentRgb, highlight) {
    var s = highlight ? 1.18 : 1.0;
    pushBox(out, x, y - 0.05, z, 0.72 * s, 0.52 * s, 0.62 * s, [0.88, 0.90, 0.96, 1.0]);
    // Pitched roof
    var ry0 = y + 0.46 * s, ry1 = y + 0.84 * s;
    var hw = 0.44 * s, hd = 0.39 * s;
    var roof = [accentRgb[0], accentRgb[1], accentRgb[2], 1.0];
    pushQuad(out, [x - hw, ry0, z + hd], [x + hw, ry0, z + hd], [x + hw * 0.1, ry1, z], [x - hw * 0.1, ry1, z], roof);
    pushQuad(out, [x + hw, ry0, z - hd], [x - hw, ry0, z - hd], [x - hw * 0.1, ry1, z], [x + hw * 0.1, ry1, z], roof);
    pushFlatTri(out, [x - hw, ry0, z - hd], [x - hw, ry0, z + hd], [x - hw * 0.1, ry1, z], roof);
    pushFlatTri(out, [x + hw, ry0, z + hd], [x + hw, ry0, z - hd], [x + hw * 0.1, ry1, z], roof);
    // Small roof antenna
    pushBox(out, x + 0.18 * s, ry0, z, 0.05, 0.42 * s, 0.05, [0.75, 0.80, 0.90, 1.0]);
  }

  function pushRepeaterTower(out, x, y, z, accentRgb, scale, enabled) {
    if (scale <= 0.01) return;
    var h = 1.48 * scale;
    var r0 = 0.24 * scale;
    var r1 = 0.06 * scale;
    var mastCol = enabled ? [0.82, 0.86, 0.95, 1.0] : [0.45, 0.48, 0.58, 0.55];
    var apex = [x, y + h, z];
    var base = [
      [x - r0, y - 0.05, z - r0],
      [x + r0, y - 0.05, z - r0],
      [x + r0, y - 0.05, z + r0],
      [x - r0, y - 0.05, z + r0]
    ];
    for (var i = 0; i < 4; i++) {
      var a = base[i], b = base[(i + 1) % 4];
      pushFlatTri(out, a, b, apex, mastCol);
    }
    // Glowing antenna beacon diamond on top
    var by = y + h + 0.18 * scale;
    var br = (enabled ? 0.20 : 0.11) * scale;
    var bCol = enabled
      ? [accentRgb[0], accentRgb[1], accentRgb[2], 1.0]
      : [0.5, 0.52, 0.6, 0.6];
    var top = [x, by + br * 1.4, z], bot = [x, by - br * 1.4, z];
    var ring = [[x - br, by, z], [x, by, z + br], [x + br, by, z], [x, by, z - br]];
    for (var j = 0; j < 4; j++) {
      pushFlatTri(out, ring[j], ring[(j + 1) % 4], top, bCol);
      pushFlatTri(out, ring[(j + 1) % 4], ring[j], bot, bCol);
    }
  }

  function pushBeam(out, pA, pB, radius, rgba) {
    var dx = pB[0] - pA[0], dy = pB[1] - pA[1], dz = pB[2] - pA[2];
    var len = Math.hypot(dx, dy, dz) || 1;
    // Perpendicular vectors
    var ux = -dz / len, uy = 0, uz = dx / len;
    var ul = Math.hypot(ux, uy, uz) || 1;
    ux = (ux / ul) * radius; uz = (uz / ul) * radius;
    var vx = 0, vy = radius, vz = 0;
    // Cross ribbon (2 intersecting quads -> visible from every angle)
    pushQuad(out,
      [pA[0] - ux, pA[1], pA[2] - uz], [pA[0] + ux, pA[1], pA[2] + uz],
      [pB[0] + ux, pB[1], pB[2] + uz], [pB[0] - ux, pB[1], pB[2] - uz], rgba
    );
    pushQuad(out,
      [pA[0], pA[1] - vy, pA[2]], [pA[0], pA[1] + vy, pA[2]],
      [pB[0], pB[1] + vy, pB[2]], [pB[0], pB[1] - vy, pB[2]], rgba
    );
  }

  function pushOrb(out, p, r, rgba) {
    var top = [p[0], p[1] + r, p[2]];
    var bot = [p[0], p[1] - r, p[2]];
    var ring = [
      [p[0] - r, p[1], p[2]],
      [p[0], p[1], p[2] + r],
      [p[0] + r, p[1], p[2]],
      [p[0], p[1], p[2] - r]
    ];
    for (var i = 0; i < 4; i++) {
      pushFlatTri(out, ring[i], ring[(i + 1) % 4], top, rgba);
      pushFlatTri(out, ring[(i + 1) % 4], ring[i], bot, rgba);
    }
  }

  function pushWaveRing(out, center, radius, thickness, rgba) {
    var segs = 24;
    for (var i = 0; i < segs; i++) {
      var a0 = (i / segs) * Math.PI * 2;
      var a1 = ((i + 1) / segs) * Math.PI * 2;
      var rIn = Math.max(0.05, radius - thickness);
      var rOut = radius;
      var p0 = [center[0] + Math.cos(a0) * rIn, center[1], center[2] + Math.sin(a0) * rIn];
      var p1 = [center[0] + Math.cos(a0) * rOut, center[1], center[2] + Math.sin(a0) * rOut];
      var p2 = [center[0] + Math.cos(a1) * rOut, center[1], center[2] + Math.sin(a1) * rOut];
      var p3 = [center[0] + Math.cos(a1) * rIn, center[1], center[2] + Math.sin(a1) * rIn];
      pushQuad(out, p0, p1, p2, p3, rgba);
    }
  }

  // ---- Shaders -----------------------------------------------------------
  var VS_SRC = [
    'attribute vec3 a_pos;',
    'attribute vec3 a_norm;',
    'attribute vec4 a_col;',
    'uniform mat4 u_mvp;',
    'uniform float u_unlit;',
    'varying vec4 v_col;',
    'void main() {',
    '  vec3 n = normalize(a_norm);',
    '  vec3 lightDir = normalize(vec3(0.55, 0.82, 0.42));',
    '  float diff = max(dot(n, lightDir), 0.0);',
    '  float rim = max(dot(n, normalize(vec3(-0.6, 0.35, -0.5))), 0.0) * 0.25;',
    '  float shade = mix(0.46 + diff * 0.58 + rim, 1.0, u_unlit);',
    '  v_col = vec4(a_col.rgb * shade, a_col.a);',
    '  gl_Position = u_mvp * vec4(a_pos, 1.0);',
    '}'
  ].join('\n');

  var FS_SRC = [
    'precision mediump float;',
    'varying vec4 v_col;',
    'void main() {',
    '  gl_FragColor = v_col;',
    '}'
  ].join('\n');

  // ---- Interactive Chapters ----------------------------------------------
  var CHAPTERS = [
    {
      id: 'direct',
      short: '1. Direkt',
      title: '0 Hops – Direktverbindung im Tal',
      text: '<strong>Alice</strong> und <strong>Lukas</strong> wohnen im selben Tal mit freier Sicht über den See. Eine LoRa-Nachricht (869,618 MHz) fliegt <strong>direkt ohne Repeater</strong> von Gerät zu Gerät – und die Bestätigung (ACK) sofort zurück.',
      badge: '0 Hops · Freie Sicht',
      badgeCls: 'ok',
      cam: { yaw: -0.35, pitch: 0.48, dist: 16.5, tx: -8.6, ty: 0.8, tz: 2.3 },
      repeaters: { rpt1: false, rpt2: false, rpt3: false },
      actionLabel: '📡 Nachricht senden',
      autoSend: true
    },
    {
      id: 'blocked',
      short: '2. Berg im Weg',
      title: 'Das Problem: Ein Berg blockiert das Funksignal',
      text: 'Jetzt will <strong>Alice</strong> ihren Freund <strong>Bob</strong> im Nachbartal erreichen. Doch dazwischen liegt ein hoher Bergkamm! LoRa-Funkwellen brauchen quasi <strong>Sichtverbindung</strong> – das Paket prallt am Berg ab.',
      badge: '❌ Signal blockiert',
      badgeCls: 'err',
      cam: { yaw: -0.18, pitch: 0.44, dist: 21.5, tx: -3.8, ty: 1.6, tz: 1.6 },
      repeaters: { rpt1: false, rpt2: false, rpt3: false },
      actionLabel: '📡 Trotzdem probieren',
      autoSend: true
    },
    {
      id: 'place_rpt',
      short: '3. Repeater (1 Hop)',
      title: 'Die Lösung: Ein Repeater auf dem Berggipfel!',
      text: 'Stell einen solarbetriebenen <strong>MeshCore-Repeater</strong> auf den Nordgipfel! Klicke unten auf den Button (oder direkt auf das <strong>+</strong> am Gipfel) – der Repeater empfängt Alices Paket und leitet es über den Berg weiter zu Bob.',
      badge: 'Interaktiv · Klicke auf den Gipfel',
      badgeCls: 'info',
      cam: { yaw: -0.15, pitch: 0.46, dist: 22.0, tx: -3.2, ty: 1.8, tz: 0.6 },
      repeaters: { rpt1: false, rpt2: false, rpt3: false },
      actionLabel: '🏔 Repeater auf Gipfel setzen',
      autoSend: false
    },
    {
      id: 'multihop',
      short: '4. Multi-Hop',
      title: 'Multi-Hop – Über mehrere Berge hinweg',
      text: '<strong>Sarah</strong> wohnt noch ein Tal weiter! Ein einzelner Repeater reicht nicht – aber <strong>Gipfel-RPT 1</strong> und <strong>Gipfel-RPT 3</strong> sehen sich gegenseitig. Das Paket hüpft automatisch über <strong>2 Hops</strong> durch die Berge bis zu Sarah!',
      badge: '2 Hops · Berg-zu-Berg',
      badgeCls: 'ok',
      cam: { yaw: 0.06, pitch: 0.44, dist: 28.0, tx: 1.2, ty: 1.8, tz: 0.8 },
      repeaters: { rpt1: true, rpt2: false, rpt3: true },
      actionLabel: '📡 Über 2 Hops senden',
      autoSend: true
    },
    {
      id: 'flood_direct',
      short: '5. Flood vs. Direct',
      title: 'Cleveres Routing: Erst Flood, dann Direct',
      text: 'Beim <strong>ersten Kontakt</strong> sendet MeshCore per <strong>FLOOD</strong> (gelb) an alle erreichbaren Repeater, um den besten Weg zu finden. Sobald Bob antwortet, <strong>merkt sich MeshCore den kürzesten Pfad</strong> – ab dann fliegt jedes Paket gezielt als <strong>DIRECT</strong> (türkis) und spart Funkzeit!',
      badge: 'Flood → Direct',
      badgeCls: 'info',
      cam: { yaw: -0.05, pitch: 0.50, dist: 24.5, tx: -1.8, ty: 1.6, tz: 1.2 },
      repeaters: { rpt1: true, rpt2: true, rpt3: true },
      actionLabel: '⚡ Flood → Direct zeigen',
      autoSend: true
    },
    {
      id: 'sandbox',
      short: '6. Ausprobieren',
      title: 'Sandbox – Bau dein eigenes Mesh!',
      text: 'Klicke <strong>Gipfel-Repeater</strong> an, um sie ein-/auszuschalten. Klicke dann ein <strong>Haus (Sender)</strong> und ein zweites <strong>Haus (Empfänger)</strong> – sieh sofort in 3D, ob und über welche Hops die Nachricht ankommt!',
      badge: 'Freier Modus',
      badgeCls: 'ok',
      cam: { yaw: 0.0, pitch: 0.48, dist: 28.5, tx: 0.5, ty: 1.6, tz: 1.0 },
      repeaters: { rpt1: true, rpt2: true, rpt3: true },
      actionLabel: '📡 Alice → Sarah testen',
      autoSend: false
    }
  ];

  // ---- Demo Instance State -----------------------------------------------
  var demo = {
    open: false,
    onClose: null,
    root: null,
    canvas: null,
    labelLayer: null,
    gl: null,
    prog: null,
    terrainBuf: null,
    terrainCount: 0,
    dynBuf: null,
    raf: null,
    timers: [],
    chapterIdx: 0,
    enabledRpts: { rpt1: false, rpt2: false, rpt3: false },
    rptScale: { rpt1: 0, rpt2: 0, rpt3: 0 },
    // Camera (spherical orbit around target)
    cam: { yaw: -0.35, pitch: 0.48, dist: 16.5, tx: -8.6, ty: 0.8, tz: 2.3 },
    camTarget: { yaw: -0.35, pitch: 0.48, dist: 16.5, tx: -8.6, ty: 0.8, tz: 2.3 },
    dragging: false,
    dragMoved: false,
    lastPtr: null,
    // Animations
    packets: [], // { from, to, color, born, dur, blockedHit, label, onDone }
    beams: [],   // { a, b, color, born, ttl, radius }
    waves: [],   // { center, color, born, dur, maxR }
    impacts: [], // { pos, born, ttl }
    // Sandbox selection
    sandboxFrom: null,
    labelEls: new Map(),
    statusNote: ''
  };

  function clearDemoTimers() {
    demo.timers.forEach(function (id) { clearTimeout(id); });
    demo.timers = [];
  }

  function schedule(ms, fn) {
    demo.timers.push(setTimeout(function () {
      if (demo.open) fn();
    }, ms));
  }

  function spawnWave(pos, color, maxR, dur) {
    demo.waves.push({
      center: [pos[0], pos[1], pos[2]],
      color: color,
      born: performance.now(),
      dur: dur || 1200,
      maxR: maxR || 4.2
    });
  }

  function spawnPacket(fromId, toId, color, opts) {
    opts = opts || {};
    var na = getNode(fromId), nb = getNode(toId);
    if (!na || !nb) return;
    var pA = nodePos(na), pB = nodePos(nb);
    var los = checkLos(fromId, toId);
    var endPos = los.clear ? pB : los.hitPos;
    var now = performance.now();
    var dur = opts.dur || (los.clear ? 950 : 620);

    spawnWave(pA, color, 3.5, 900);
    demo.beams.push({
      a: pA,
      b: endPos,
      color: los.clear ? color : [0.98, 0.24, 0.24],
      born: now,
      ttl: opts.beamTtl || 3400,
      radius: opts.radius || 0.09
    });
    demo.packets.push({
      a: pA,
      b: endPos,
      color: los.clear ? color : [0.98, 0.28, 0.28],
      born: now,
      dur: dur,
      blocked: !los.clear,
      onDone: function () {
        if (!los.clear) {
          demo.impacts.push({ pos: endPos, born: performance.now(), ttl: 2600 });
          spawnWave(endPos, [0.98, 0.24, 0.24], 2.4, 700);
        } else {
          spawnWave(pB, color, 2.8, 850);
        }
        if (typeof opts.onDone === 'function') opts.onDone(los.clear);
      }
    });
  }

  function animatePath(path, color, onFinished, opts) {
    opts = opts || {};
    if (!path || path.length < 2) {
      if (typeof onFinished === 'function') onFinished(false);
      return;
    }
    var idx = 0;
    function nextHop() {
      if (!demo.open) return;
      spawnPacket(path[idx], path[idx + 1], color, {
        dur: opts.dur || 880,
        beamTtl: opts.beamTtl || 4200,
        radius: opts.radius || 0.095,
        onDone: function (ok) {
          if (!ok) {
            if (typeof onFinished === 'function') onFinished(false);
            return;
          }
          idx++;
          if (idx < path.length - 1) {
            schedule(140, nextHop);
          } else if (typeof onFinished === 'function') {
            onFinished(true);
          }
        }
      });
    }
    nextHop();
  }

  function setStatus(html, cls) {
    demo.statusNote = html || '';
    if (!demo.root) return;
    var el = demo.root.querySelector('[data-csdemo-status]');
    if (!el) return;
    el.className = 'csdemo-status' + (cls ? (' ' + cls) : '') + (html ? ' visible' : '');
    el.innerHTML = html || '';
  }

  // ---- Run Chapter Action ------------------------------------------------
  function runChapterAction() {
    clearDemoTimers();
    var ch = CHAPTERS[demo.chapterIdx];
    if (!ch) return;

    if (ch.id === 'direct') {
      setStatus('📡 Alice sendet Nachricht direkt an Lukas…', 'info');
      animatePath(['alice', 'lukas'], [0.16, 0.94, 0.48], function () {
        setStatus('✅ Angekommen! Lukas sendet ACK direkt zurück…', 'ok');
        schedule(350, function () {
          animatePath(['lukas', 'alice'], [0.22, 0.78, 0.98], function () {
            setStatus('✅ Direktverbindung erfolgreich (0 Hops)!', 'ok');
          }, { dur: 760 });
        });
      });
    } else if (ch.id === 'blocked') {
      setStatus('📡 Alice versucht Bob direkt zu erreichen…', 'info');
      spawnPacket('alice', 'bob', [0.98, 0.62, 0.14], {
        dur: 680,
        beamTtl: 4800,
        onDone: function () {
          setStatus('❌ Vom Berg blockiert! LoRa kommt nicht durch den Fels hindurch.', 'err');
        }
      });
    } else if (ch.id === 'place_rpt') {
      if (!demo.enabledRpts.rpt1) {
        demo.enabledRpts.rpt1 = true;
        updateUi();
        setStatus('🏔 Gipfel-Repeater 1 aktiviert! Sende jetzt Alices Nachricht…', 'info');
        schedule(650, function () {
          animatePath(['alice', 'rpt1', 'bob'], [0.16, 0.94, 0.48], function () {
            setStatus('✅ 1 Hop über den Gipfel! Bob sendet ACK zurück…', 'ok');
            schedule(360, function () {
              animatePath(['bob', 'rpt1', 'alice'], [0.22, 0.78, 0.98], function () {
                setStatus('✅ Geschafft! Mit 1 Berg-Repeater sind beide Täler verbunden.', 'ok');
              }, { dur: 780 });
            });
          });
        });
      } else {
        setStatus('📡 Alice sendet über Gipfel-RPT 1 zu Bob…', 'info');
        animatePath(['alice', 'rpt1', 'bob'], [0.16, 0.94, 0.48], function () {
          setStatus('✅ Angekommen über 1 Hop! ACK fliegt zurück…', 'ok');
          schedule(300, function () {
            animatePath(['bob', 'rpt1', 'alice'], [0.22, 0.78, 0.98], null, { dur: 760 });
          });
        });
      }
    } else if (ch.id === 'multihop') {
      setStatus('📡 Alice → Gipfel-RPT 1 → Gipfel-RPT 3 → Sarah (2 Hops)…', 'info');
      animatePath(['alice', 'rpt1', 'rpt3', 'sarah'], [0.16, 0.94, 0.48], function () {
        setStatus('✅ Nach 2 Hops bei Sarah angekommen! ACK kommt zurück…', 'ok');
        schedule(400, function () {
          animatePath(['sarah', 'rpt3', 'rpt1', 'alice'], [0.22, 0.78, 0.98], function () {
            setStatus('✅ Multi-Hop komplett! Über mehrere Bergketten ohne Internet.', 'ok');
          }, { dur: 700 });
        });
      }, { dur: 820 });
    } else if (ch.id === 'flood_direct') {
      setStatus('🌊 Phase 1 (FLOOD): Erste Nachricht flutet alle Repeater, um Bob zu finden…', 'info');
      var floodCol = [0.98, 0.74, 0.16];
      spawnPacket('alice', 'rpt1', floodCol, { dur: 750, beamTtl: 2400 });
      spawnPacket('alice', 'rpt2', floodCol, { dur: 750, beamTtl: 2400 });
      schedule(820, function () {
        spawnPacket('rpt1', 'bob', floodCol, { dur: 750, beamTtl: 2200 });
        spawnPacket('rpt2', 'bob', floodCol, { dur: 750, beamTtl: 2200 });
        spawnPacket('rpt1', 'rpt3', [0.72, 0.45, 0.98], { dur: 780, beamTtl: 1800 });
      });
      schedule(1950, function () {
        setStatus('⚡ Phase 2 (DIRECT): MeshCore kennt jetzt den besten Weg – nur noch 1 direkter Pfad!', 'ok');
        animatePath(['bob', 'rpt1', 'alice'], [0.13, 0.86, 0.96], function () {
          schedule(350, function () {
            animatePath(['alice', 'rpt1', 'bob'], [0.16, 0.94, 0.48], function () {
              setStatus('✅ DIRECT-Route gelernt! Alle anderen Repeater bleiben still.', 'ok');
            }, { dur: 720, radius: 0.12 });
          });
        }, { dur: 720, radius: 0.12 });
      });
    } else if (ch.id === 'sandbox') {
      sendSandbox('alice', 'sarah');
    }
  }

  function sendSandbox(fromId, toId) {
    clearDemoTimers();
    var na = getNode(fromId), nb = getNode(toId);
    if (!na || !nb) return;
    var path = findMeshPath(fromId, toId, demo.enabledRpts);
    if (!path) {
      setStatus('❌ Kein Weg von ' + na.name + ' zu ' + nb.name + '! Schalte oben einen Gipfel-Repeater ein.', 'err');
      spawnPacket(fromId, toId, [0.98, 0.28, 0.28], { dur: 650, beamTtl: 3200 });
      return;
    }
    var hops = path.length - 2;
    var hopTxt = hops === 0 ? 'Direkt (0 Hops)' : (hops + (hops === 1 ? ' Hop' : ' Hops'));
    setStatus('📡 ' + na.name + ' → ' + nb.name + ' (' + hopTxt + ')…', 'info');
    animatePath(path, [0.16, 0.94, 0.48], function () {
      setStatus('✅ Angekommen über ' + hopTxt + '! ACK zurück…', 'ok');
      var rev = path.slice().reverse();
      schedule(320, function () {
        animatePath(rev, [0.22, 0.78, 0.98], function () {
          setStatus('✅ ' + na.name + ' ↔ ' + nb.name + ': ' + hopTxt + ' erfolgreich!', 'ok');
        }, { dur: 680 });
      });
    }, { dur: 740 });
  }

  function selectChapter(idx) {
    clearDemoTimers();
    demo.chapterIdx = Math.max(0, Math.min(CHAPTERS.length - 1, idx));
    var ch = CHAPTERS[demo.chapterIdx];
    demo.enabledRpts = {
      rpt1: Boolean(ch.repeaters.rpt1),
      rpt2: Boolean(ch.repeaters.rpt2),
      rpt3: Boolean(ch.repeaters.rpt3)
    };
    demo.camTarget = {
      yaw: ch.cam.yaw, pitch: ch.cam.pitch, dist: ch.cam.dist,
      tx: ch.cam.tx, ty: ch.cam.ty, tz: ch.cam.tz
    };
    demo.packets = [];
    demo.beams = [];
    demo.waves = [];
    demo.impacts = [];
    demo.sandboxFrom = null;
    setStatus('', '');
    updateUi();
    if (ch.autoSend) {
      schedule(700, runChapterAction);
    }
  }

  function onNodeLabelClick(node) {
    var ch = CHAPTERS[demo.chapterIdx];
    if (ch.id === 'place_rpt' && node.id === 'rpt1') {
      runChapterAction();
      return;
    }
    if (ch.id !== 'sandbox') return;
    if (node.role === 'repeater') {
      demo.enabledRpts[node.id] = !demo.enabledRpts[node.id];
      setStatus(
        (demo.enabledRpts[node.id] ? '✅ ' : '⏸ ') + node.name + (demo.enabledRpts[node.id] ? ' eingeschaltet' : ' ausgeschaltet'),
        demo.enabledRpts[node.id] ? 'ok' : 'info'
      );
      updateUi();
      return;
    }
    if (!demo.sandboxFrom) {
      demo.sandboxFrom = node.id;
      setStatus('📍 Sender: <strong>' + node.name + '</strong> – klicke jetzt ein Ziel-Haus!', 'info');
      updateUi();
    } else if (demo.sandboxFrom === node.id) {
      demo.sandboxFrom = null;
      setStatus('', '');
      updateUi();
    } else {
      var from = demo.sandboxFrom;
      demo.sandboxFrom = null;
      updateUi();
      sendSandbox(from, node.id);
    }
  }

  // ---- UI Sync -----------------------------------------------------------
  function updateUi() {
    if (!demo.root) return;
    var ch = CHAPTERS[demo.chapterIdx];
    var titleEl = demo.root.querySelector('[data-csdemo-title]');
    var textEl = demo.root.querySelector('[data-csdemo-text]');
    var badgeEl = demo.root.querySelector('[data-csdemo-badge]');
    var actBtn = demo.root.querySelector('[data-csdemo-action]');
    var prevBtn = demo.root.querySelector('[data-csdemo-prev]');
    var nextBtn = demo.root.querySelector('[data-csdemo-next]');

    if (titleEl) titleEl.textContent = ch.title;
    if (textEl) textEl.innerHTML = ch.text;
    if (badgeEl) {
      badgeEl.className = 'csdemo-badge ' + (ch.badgeCls || 'info');
      badgeEl.textContent = ch.badge;
    }
    if (actBtn) {
      if (ch.id === 'place_rpt' && demo.enabledRpts.rpt1) {
        actBtn.textContent = '📡 Nochmal senden (1 Hop)';
      } else {
        actBtn.textContent = ch.actionLabel;
      }
    }
    if (prevBtn) prevBtn.disabled = demo.chapterIdx === 0;
    if (nextBtn) nextBtn.textContent = demo.chapterIdx === CHAPTERS.length - 1 ? 'Fertig ✓' : 'Weiter ▸';

    demo.root.querySelectorAll('[data-csdemo-step]').forEach(function (b) {
      var i = Number(b.getAttribute('data-csdemo-step'));
      b.classList.toggle('active', i === demo.chapterIdx);
    });

    // Update node label badges
    WORLD_NODES.forEach(function (n) {
      var el = demo.labelEls.get(n.id);
      if (!el) return;
      var isPlaceTarget = ch.id === 'place_rpt' && n.id === 'rpt1' && !demo.enabledRpts.rpt1;
      var isSandbox = ch.id === 'sandbox';
      var isOn = n.role === 'user' || demo.enabledRpts[n.id];
      var hidden = n.role === 'repeater' && !isOn && !isPlaceTarget && !isSandbox;
      el.classList.toggle('hidden', hidden);
      el.classList.toggle('clickable', isPlaceTarget || isSandbox);
      el.classList.toggle('place-cta', isPlaceTarget);
      el.classList.toggle('off', n.role === 'repeater' && !isOn && isSandbox);
      el.classList.toggle('selected', demo.sandboxFrom === n.id);
      if (isPlaceTarget) {
        el.innerHTML = '<span class="csdemo-dot pulse"></span> + Repeater platzieren';
      } else if (n.role === 'repeater') {
        el.innerHTML = '<span class="csdemo-dot ' + (isOn ? 'on' : 'off') + '"></span> ' + n.name + (isSandbox ? (isOn ? ' (AN)' : ' (AUS)') : '');
      } else {
        el.innerHTML = '<span class="csdemo-dot user"></span> ' + n.name;
      }
    });
  }

  // ---- WebGL Init & Render Loop ------------------------------------------
  function compileShader(gl, type, src) {
    var sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      throw new Error(gl.getShaderInfoLog(sh));
    }
    return sh;
  }

  function initGl(canvas) {
    var gl = canvas.getContext('webgl', { antialias: true, alpha: false, powerPreference: 'high-performance' })
      || canvas.getContext('experimental-webgl', { antialias: true, alpha: false });
    if (!gl) throw new Error('WebGL nicht verfügbar');

    var prog = gl.createProgram();
    gl.attachShader(prog, compileShader(gl, gl.VERTEX_SHADER, VS_SRC));
    gl.attachShader(prog, compileShader(gl, gl.FRAGMENT_SHADER, FS_SRC));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      throw new Error(gl.getProgramInfoLog(prog));
    }

    demo.gl = gl;
    demo.prog = prog;
    demo.aPos = gl.getAttribLocation(prog, 'a_pos');
    demo.aNorm = gl.getAttribLocation(prog, 'a_norm');
    demo.aCol = gl.getAttribLocation(prog, 'a_col');
    demo.uMvp = gl.getUniformLocation(prog, 'u_mvp');
    demo.uUnlit = gl.getUniformLocation(prog, 'u_unlit');

    var terrainVerts = buildTerrainMesh();
    demo.terrainBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, demo.terrainBuf);
    gl.bufferData(gl.ARRAY_BUFFER, terrainVerts, gl.STATIC_DRAW);
    demo.terrainCount = terrainVerts.length / 10;

    demo.dynBuf = gl.createBuffer();
  }

  function resizeCanvas() {
    if (!demo.canvas || !demo.gl) return;
    var dpr = Math.min(window.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.floor(demo.canvas.clientWidth * dpr));
    var h = Math.max(1, Math.floor(demo.canvas.clientHeight * dpr));
    if (demo.canvas.width !== w || demo.canvas.height !== h) {
      demo.canvas.width = w;
      demo.canvas.height = h;
      demo.gl.viewport(0, 0, w, h);
    }
  }

  function renderFrame(now) {
    demo.raf = null;
    if (!demo.open || !demo.gl) return;
    resizeCanvas();
    var gl = demo.gl;

    // Smooth camera lerp to chapter target (and very gentle idle breathing)
    var c = demo.cam, t = demo.camTarget;
    var k = demo.dragging ? 0.35 : 0.085;
    c.yaw += (t.yaw - c.yaw) * k;
    c.pitch += (t.pitch - c.pitch) * k;
    c.dist += (t.dist - c.dist) * k;
    c.tx += (t.tx - c.tx) * k;
    c.ty += (t.ty - c.ty) * k;
    c.tz += (t.tz - c.tz) * k;

    // Smoothly grow/shrink repeater towers
    ['rpt1', 'rpt2', 'rpt3'].forEach(function (id) {
      var targetS = demo.enabledRpts[id] ? 1.0 : (CHAPTERS[demo.chapterIdx].id === 'sandbox' ? 0.45 : 0.0);
      demo.rptScale[id] += (targetS - demo.rptScale[id]) * 0.14;
    });

    var eye = [
      c.tx + Math.sin(c.yaw) * Math.cos(c.pitch) * c.dist,
      c.ty + Math.sin(c.pitch) * c.dist,
      c.tz + Math.cos(c.yaw) * Math.cos(c.pitch) * c.dist
    ];
    var aspect = demo.canvas.width / Math.max(1, demo.canvas.height);
    var proj = mat4Perspective(42 * Math.PI / 180, aspect, 0.3, 160);
    var view = mat4LookAt(eye, [c.tx, c.ty, c.tz], [0, 1, 0]);
    var mvp = mat4Mul(proj, view);

    // Night-alpine deep twilight sky
    gl.clearColor(0.047, 0.043, 0.125, 1.0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.disable(gl.CULL_FACE);

    gl.useProgram(demo.prog);
    gl.uniformMatrix4fv(demo.uMvp, false, mvp);
    var stride = 40; // 10 floats * 4 bytes

    function drawBuffer(buf, count, unlit) {
      if (!count) return;
      gl.uniform1f(demo.uUnlit, unlit ? 1.0 : 0.0);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf);
      gl.enableVertexAttribArray(demo.aPos);
      gl.enableVertexAttribArray(demo.aNorm);
      gl.enableVertexAttribArray(demo.aCol);
      gl.vertexAttribPointer(demo.aPos, 3, gl.FLOAT, false, stride, 0);
      gl.vertexAttribPointer(demo.aNorm, 3, gl.FLOAT, false, stride, 12);
      gl.vertexAttribPointer(demo.aCol, 4, gl.FLOAT, false, stride, 24);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    }

    // 1. Draw Low-Poly Alpine Terrain Diorama
    drawBuffer(demo.terrainBuf, demo.terrainCount, false);

    // 2. Build & draw lit 3D Houses + Repeater Towers
    var lit = [];
    WORLD_NODES.forEach(function (n) {
      var gy = terrainHeight(n.x, n.z);
      if (n.role === 'user') {
        pushHouse(lit, n.x, gy, n.z, n.color, demo.sandboxFrom === n.id);
      } else {
        pushRepeaterTower(lit, n.x, gy, n.z, n.color, demo.rptScale[n.id], demo.enabledRpts[n.id]);
      }
    });
    if (lit.length) {
      gl.bindBuffer(gl.ARRAY_BUFFER, demo.dynBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(lit), gl.DYNAMIC_DRAW);
      drawBuffer(demo.dynBuf, lit.length / 10, false);
    }

    // 3. Build & draw unlit glowing FX (Beams, Packet Orbs, Radio Wave Rings, Impact Bursts)
    var fx = [];
    demo.beams = demo.beams.filter(function (b) {
      var age = now - b.born;
      if (age > b.ttl) return false;
      var fade = Math.max(0, 1 - Math.max(0, age - b.ttl * 0.55) / (b.ttl * 0.45));
      pushBeam(fx, b.a, b.b, b.radius, [b.color[0], b.color[1], b.color[2], 0.85 * fade]);
      return true;
    });

    demo.waves = demo.waves.filter(function (w) {
      var tW = (now - w.born) / w.dur;
      if (tW >= 1) return false;
      var r = 0.25 + w.maxR * (1 - Math.pow(1 - tW, 2));
      var alpha = (1 - tW) * 0.72;
      pushWaveRing(fx, w.center, r, 0.14, [w.color[0], w.color[1], w.color[2], alpha]);
      return true;
    });

    demo.impacts = demo.impacts.filter(function (imp) {
      var tI = (now - imp.born) / imp.ttl;
      if (tI >= 1) return false;
      var pulse = 0.32 + Math.sin(now * 0.015) * 0.07;
      pushOrb(fx, imp.pos, pulse, [1.0, 0.22, 0.22, 1 - tI * 0.75]);
      return true;
    });

    var finishedPackets = [];
    demo.packets = demo.packets.filter(function (pk) {
      var tP = (now - pk.born) / pk.dur;
      if (tP >= 1) {
        finishedPackets.push(pk);
        return false;
      }
      var cur = [
        pk.a[0] + (pk.b[0] - pk.a[0]) * tP,
        pk.a[1] + (pk.b[1] - pk.a[1]) * tP,
        pk.a[2] + (pk.b[2] - pk.a[2]) * tP
      ];
      pushOrb(fx, cur, 0.26, [1.0, 1.0, 1.0, 1.0]);
      pushOrb(fx, cur, 0.42, [pk.color[0], pk.color[1], pk.color[2], 0.55]);
      return true;
    });

    if (fx.length) {
      gl.bindBuffer(gl.ARRAY_BUFFER, demo.dynBuf);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(fx), gl.DYNAMIC_DRAW);
      drawBuffer(demo.dynBuf, fx.length / 10, true);
    }

    finishedPackets.forEach(function (pk) {
      if (typeof pk.onDone === 'function') pk.onDone();
    });

    // 4. Update 3D-projected HTML Labels
    var cssW = demo.canvas.clientWidth;
    var cssH = demo.canvas.clientHeight;
    WORLD_NODES.forEach(function (n) {
      var el = demo.labelEls.get(n.id);
      if (!el || el.classList.contains('hidden')) return;
      var p = nodePos(n);
      var scr = projectToScreen(mvp, [p[0], p[1] + 0.55, p[2]], cssW, cssH);
      if (!scr || scr.x < -60 || scr.x > cssW + 60 || scr.y < -40 || scr.y > cssH + 40) {
        el.style.opacity = '0';
      } else {
        el.style.opacity = '1';
        el.style.transform = 'translate(-50%, -100%) translate3d(' + scr.x.toFixed(1) + 'px,' + scr.y.toFixed(1) + 'px,0)';
      }
    });

    demo.raf = requestAnimationFrame(renderFrame);
  }

  // ---- Pointer / Touch Orbit Controls ------------------------------------
  function bindCanvasControls(canvas) {
    canvas.addEventListener('pointerdown', function (e) {
      demo.dragging = true;
      demo.dragMoved = false;
      demo.lastPtr = { x: e.clientX, y: e.clientY };
      if (canvas.setPointerCapture) try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    });
    canvas.addEventListener('pointermove', function (e) {
      if (!demo.dragging || !demo.lastPtr) return;
      var dx = e.clientX - demo.lastPtr.x;
      var dy = e.clientY - demo.lastPtr.y;
      if (Math.abs(dx) + Math.abs(dy) > 3) demo.dragMoved = true;
      demo.lastPtr = { x: e.clientX, y: e.clientY };
      demo.camTarget.yaw -= dx * 0.0075;
      demo.camTarget.pitch = Math.max(0.18, Math.min(1.25, demo.camTarget.pitch + dy * 0.006));
    });
    var endDrag = function () { demo.dragging = false; demo.lastPtr = null; };
    canvas.addEventListener('pointerup', endDrag);
    canvas.addEventListener('pointercancel', endDrag);
    canvas.addEventListener('wheel', function (e) {
      e.preventDefault();
      demo.camTarget.dist = Math.max(10, Math.min(40, demo.camTarget.dist + e.deltaY * 0.015));
    }, { passive: false });
  }

  // ---- Build DOM & Lifecycle ---------------------------------------------
  function openDemo(onClose) {
    if (demo.open) return;
    demo.open = true;
    demo.onClose = typeof onClose === 'function' ? onClose : null;
    document.body.classList.add('csdemo-open');

    var root = document.createElement('div');
    root.className = 'csdemo-stage';
    root.innerHTML =
      '<canvas class="csdemo-canvas"></canvas>' +
      '<div class="csdemo-labels"></div>' +
      '<div class="csdemo-topbar">' +
        '<div class="csdemo-brand"><span class="csdemo-brand-dot"></span><strong>MeshCore 3D Demo</strong><span>Isolierte Modellwelt</span></div>' +
        '<div class="csdemo-top-actions">' +
          '<button type="button" class="csdemo-top-btn" data-csdemo-3d>🗺 Live 3D-Karte</button>' +
          '<button type="button" class="csdemo-top-btn csdemo-close-btn" data-csdemo-close>✕ Schließen</button>' +
        '</div>' +
      '</div>' +
      '<div class="csdemo-status" data-csdemo-status></div>' +
      '<div class="csdemo-hud">' +
        '<div class="csdemo-steps">' +
          CHAPTERS.map(function (ch, idx) {
            return '<button type="button" data-csdemo-step="' + idx + '">' + ch.short + '</button>';
          }).join('') +
        '</div>' +
        '<div class="csdemo-card">' +
          '<div class="csdemo-card-head">' +
            '<h3 data-csdemo-title></h3>' +
            '<span class="csdemo-badge" data-csdemo-badge></span>' +
          '</div>' +
          '<p class="csdemo-text" data-csdemo-text></p>' +
          '<div class="csdemo-controls">' +
            '<button type="button" class="csdemo-btn" data-csdemo-prev>◂ Zurück</button>' +
            '<button type="button" class="csdemo-btn csdemo-btn-accent" data-csdemo-action></button>' +
            '<button type="button" class="csdemo-btn csdemo-btn-primary" data-csdemo-next>Weiter ▸</button>' +
          '</div>' +
        '</div>' +
        '<div class="csdemo-hint">Ziehen zum Drehen · Scrollen zum Zoomen · Klicke auf Gipfel/Häuser</div>' +
      '</div>';

    document.body.appendChild(root);
    demo.root = root;
    demo.canvas = root.querySelector('.csdemo-canvas');
    demo.labelLayer = root.querySelector('.csdemo-labels');

    // Create floating 3D labels
    demo.labelEls.clear();
    WORLD_NODES.forEach(function (n) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'csdemo-node-label ' + n.role;
      btn.addEventListener('click', function () { onNodeLabelClick(n); });
      demo.labelLayer.appendChild(btn);
      demo.labelEls.set(n.id, btn);
    });

    root.querySelector('[data-csdemo-close]').addEventListener('click', function () { closeDemo(true); });
    root.querySelector('[data-csdemo-3d]').addEventListener('click', function () {
      closeDemo(false);
      location.hash = '#/3d';
    });
    root.querySelector('[data-csdemo-action]').addEventListener('click', runChapterAction);
    root.querySelector('[data-csdemo-prev]').addEventListener('click', function () { selectChapter(demo.chapterIdx - 1); });
    root.querySelector('[data-csdemo-next]').addEventListener('click', function () {
      if (demo.chapterIdx >= CHAPTERS.length - 1) closeDemo(true);
      else selectChapter(demo.chapterIdx + 1);
    });
    root.querySelectorAll('[data-csdemo-step]').forEach(function (b) {
      b.addEventListener('click', function () { selectChapter(Number(b.getAttribute('data-csdemo-step'))); });
    });

    demo.escHandler = function (e) { if (e.key === 'Escape') closeDemo(true); };
    window.addEventListener('keydown', demo.escHandler);

    try {
      initGl(demo.canvas);
      bindCanvasControls(demo.canvas);
      selectChapter(0);
      demo.raf = requestAnimationFrame(renderFrame);
    } catch (err) {
      console.error('[corescope-3d-demo] WebGL init failed', err);
      setStatus('WebGL konnte nicht gestartet werden: ' + err.message, 'err');
    }
  }

  function closeDemo(invokeCb) {
    if (!demo.open) return;
    demo.open = false;
    clearDemoTimers();
    if (demo.raf) { cancelAnimationFrame(demo.raf); demo.raf = null; }
    if (demo.escHandler) { window.removeEventListener('keydown', demo.escHandler); demo.escHandler = null; }
    if (demo.root) { demo.root.remove(); demo.root = null; }
    demo.canvas = demo.labelLayer = demo.gl = null;
    demo.labelEls.clear();
    document.body.classList.remove('csdemo-open');
    var cb = demo.onClose;
    demo.onClose = null;
    if (invokeCb && typeof cb === 'function') cb();
  }

  window.CS3D_Demo = {
    version: DEMO_VERSION,
    open: openDemo,
    close: closeDemo,
    isOpen: function () { return demo.open; }
  };

  console.info('[corescope-3d-demo] ' + DEMO_VERSION + ' ready');
})();
