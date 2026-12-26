// 3D view of the villas (three.js r147 + OrbitControls, loaded before this file)
window.V3D = (function () {
  const S = 0.1; // image px -> world units
  let offY = 0, R = null, scene, cam, ctl, wrap, labWrap, villaObjs = {}, labels = [], pads = [], pins = [], raf = 0, onPick = null, onHover = null, anim = null, colCache = {}, probe;

  function ok() {
    if (!window.THREE || !THREE.OrbitControls) return false;
    try { const c = document.createElement('canvas'); return !!(c.getContext('webgl2') || c.getContext('webgl')); } catch (e) { return false; }
  }
  const cen = P => [P.reduce((s, p) => s + p[0], 0) / P.length, P.reduce((s, p) => s + p[1], 0) / P.length];
  const shrink = (P, k, c) => { c = c || cen(P); return P.map(p => [c[0] + (p[0] - c[0]) * k, c[1] + (p[1] - c[1]) * k]); };
  function hull(pts) {
    pts = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
    const lo = [], up = [];
    for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
    for (const p of pts.slice().reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
    return lo.slice(0, -1).concat(up.slice(0, -1));
  }
  // polygon in image px -> extruded mesh standing on y=y0 with height h
  function prism(P, y0, h, mat) {
    const sh = new THREE.Shape(P.map(p => new THREE.Vector2(p[0] * S, -p[1] * S)));
    const g = new THREE.ExtrudeGeometry(sh, { depth: h, bevelEnabled: false });
    g.rotateX(-Math.PI / 2);
    g.translate(0, y0, 0);
    const m = new THREE.Mesh(g, mat);
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }
  // u runs 0..1 across the villa, so a 1px-high texture paints it in side-by-side bands
  function alongUV(g, P) {
    let a = [(P[0][0] + P[3][0]) / 2, (P[0][1] + P[3][1]) / 2], b = [(P[1][0] + P[2][0]) / 2, (P[1][1] + P[2][1]) / 2];
    if (a[0] > b[0]) [a, b] = [b, a];
    const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy, p = g.attributes.position, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) uv.setXY(i, Math.min(.999, Math.max(.001, ((p.getX(i) / S - a[0]) * dx + (p.getZ(i) / S - a[1]) * dy) / L)), .5);
  }
  // parts: [[css colour, share], ...] or null for one plain colour
  function bands(o, parts) {
    const key = JSON.stringify(parts); if (o.key === key) return; o.key = key;
    const d = o.tex.image.data; if (!parts) d.fill(255);
    else { let x = 0; for (const [c, w] of parts) { const k = new THREE.Color(c), e = Math.round((x + w) * 64); for (let i = Math.round(x * 64); i < e && i < 64; i++) d.set([k.r * 255, k.g * 255, k.b * 255, 255], i * 4); x += w; } }
    o.tex.needsUpdate = true;
  }
  function wallTexture() {
    const c = document.createElement('canvas'); c.width = 128; c.height = 128;
    const x = c.getContext('2d');
    x.fillStyle = '#dcc6a3'; x.fillRect(0, 0, 128, 128);
    x.fillStyle = '#a9805a'; x.fillRect(0, 60, 128, 6);
    x.fillStyle = '#5a3d26';
    x.fillRect(34, 14, 60, 32); x.fillRect(34, 80, 60, 32);
    x.fillStyle = '#9fb4c0'; x.fillRect(36, 16, 26, 28); x.fillRect(36, 82, 26, 28);
    const t = new THREE.CanvasTexture(c);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(0.45, 1 / 3.0);
    return t;
  }
  function resolve(css) {
    if (colCache[css]) return colCache[css];
    probe.style.color = ''; probe.style.color = css;
    const v = getComputedStyle(probe).color;
    return (colCache[css] = new THREE.Color(v).convertSRGBToLinear());
  }

  function init(el, lab, D, opts) {
    if (!ok()) return false;
    wrap = el; labWrap = lab; onPick = opts.pick; onHover = opts.hover;
    probe = document.createElement('span'); probe.style.display = 'none'; document.body.appendChild(probe);
    try {
      R = new THREE.WebGLRenderer({ antialias: true });
    } catch (e) { return false; }
    R.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
    R.outputEncoding = THREE.sRGBEncoding;
    wrap.appendChild(R.domElement);
    scene = new THREE.Scene();
    scene.background = new THREE.Color('#15110d');
    scene.fog = new THREE.Fog('#15110d', 420, 900);
    const W = D.W * S, Hh = D.H * S, cx = W / 2, cz = Hh / 2;
    cam = new THREE.PerspectiveCamera(38, 1, 0.5, 3000);
    cam.position.set(cx, 230, cz + 260);
    ctl = new THREE.OrbitControls(cam, R.domElement);
    ctl.target.set(cx, 0, cz);
    ctl.enableDamping = true; ctl.dampingFactor = 0.08;
    ctl.maxPolarAngle = Math.PI * 0.46; ctl.minDistance = 12; ctl.maxDistance = 700;
    ctl.screenSpacePanning = false;
    ctl.update();

    scene.add(new THREE.HemisphereLight('#fff1dc', '#2a2017', 0.85));
    const sun = new THREE.DirectionalLight('#fff4e0', 0.95);
    sun.position.set(cx - 160, 260, cz - 120);
    sun.target.position.set(cx, 0, cz);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera; sc.left = -230; sc.right = 230; sc.top = 230; sc.bottom = -230; sc.near = 10; sc.far = 800;
    sun.shadow.bias = -0.0008;
    scene.add(sun); scene.add(sun.target);

    const ground = new THREE.Mesh(new THREE.PlaneGeometry(W * 1.6, Hh * 1.6), new THREE.MeshStandardMaterial({ color: '#221b14', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.set(cx, -0.01, cz); ground.receiveShadow = true;
    scene.add(ground);

    const wallMat = new THREE.MeshStandardMaterial({ map: wallTexture(), roughness: 0.9 });
    const capMat = new THREE.MeshStandardMaterial({ color: '#8b5e3c', roughness: 0.95 });
    const sandMat = new THREE.MeshStandardMaterial({ color: '#ecdcc0', roughness: 1 });
    const VB = {}; for (const v of D.villas) VB[v.n] = v;

    // plots: colored rim + sand pad
    for (const p of D.plots) {
      const pts = p.v.flatMap(n => VB[n].poly);
      const h = hull(pts), c = cen(h);
      const rimMat = new THREE.MeshStandardMaterial({ color: '#6b4526', roughness: 0.8 });
      for (const m of [prism(shrink(h, 1.16, c), 0, 0.35, rimMat), prism(shrink(h, 1.1, c), 0, 0.5, sandMat)]) { m.userData.p = p.id; pads.push(m); scene.add(m); }
      labels.push({ el: mk('pl', p.v[0] + '–' + p.v[3]), pos: new THREE.Vector3(c[0] * S, 6.2, c[1] * S), kind: 'p', p: p.id });
    }
    // villas
    for (const v of D.villas) {
      const B = shrink(v.poly, 0.93);
      const g = new THREE.Group(); g.userData.n = v.n;
      const body = prism(B, 0.5, 3.0, [capMat, wallMat]);
      const tex = new THREE.DataTexture(new Uint8Array(64 * 4).fill(255), 64, 1, THREE.RGBAFormat);
      tex.encoding = THREE.sRGBEncoding; tex.needsUpdate = true;
      const roofMat = new THREE.MeshStandardMaterial({ map: tex, color: '#888', roughness: 0.6, transparent: true });
      const roof = prism(shrink(B, 1.03), 3.5, 0.28, roofMat);
      const annexB = shrink(B, 0.5);
      const annex = prism(annexB, 3.78, 1.5, [capMat, wallMat]);
      const annexRoof = prism(shrink(annexB, 1.06), 5.28, 0.22, roofMat);
      for (const m of [roof, annexRoof]) alongUV(m.geometry, v.poly);
      for (const m of [body, roof, annex, annexRoof]) { m.userData.n = v.n; g.add(m); }
      scene.add(g);
      villaObjs[v.n] = { g, roofMat, tex, c: cen(v.poly) };
    }
    // white pins over the selected villa(s)
    const pinGeo = new THREE.ConeGeometry(0.9, 2.4, 4); pinGeo.rotateX(Math.PI);
    const pinMat = new THREE.MeshBasicMaterial({ color: '#ffffff' });
    for (let i = 0; i < 4; i++) { const m = new THREE.Mesh(pinGeo, pinMat); m.visible = false; scene.add(m); pins.push(m); }
    // cluster pills
    const cl = {}; for (const v of D.villas) (cl[v.c] || (cl[v.c] = [])).push(cen(v.poly));
    for (const [c, P] of Object.entries(cl)) {
      const m = cen(P);
      const el = mk('cp', 'Cluster ' + c);
      labels.push({ el, pos: new THREE.Vector3(m[0] * S, 11, m[1] * S), kind: 'c', c: +c });
    }

    const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
    let down = null, hoverT = 0;
    const pickAt = e => {
      const r = R.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      for (const L of labels) { // a tap on a plot's number picks the plot
        if (L.kind !== 'p' || L.el.style.display === 'none') continue;
        const b = L.el.getBoundingClientRect();
        if (e.clientX > b.left - 5 && e.clientX < b.right + 5 && e.clientY > b.top - 8 && e.clientY < b.bottom + 8) return { p: L.p };
      }
      ray.setFromCamera(ndc, cam);
      const hit = ray.intersectObjects([...Object.values(villaObjs).map(o => o.g), ...pads], true)[0];
      return hit ? hit.object.userData : {};
    };
    R.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY]; });
    R.domElement.addEventListener('pointerup', e => {
      if (down && Math.abs(e.clientX - down[0]) + Math.abs(e.clientY - down[1]) < 6) { const { n, p } = pickAt(e); if (n) onPick(n); else if (p != null) opts.pickPlot(p); }
      down = null;
    });
    R.domElement.addEventListener('pointermove', e => {
      const now = performance.now(); if (now - hoverT < 60 || e.buttons) return; hoverT = now;
      const { n, p } = pickAt(e); R.domElement.style.cursor = n || p != null ? 'pointer' : 'grab'; onHover(n, e);
    });
    R.domElement.addEventListener('pointerleave', () => onHover(null));
    const ro3 = new ResizeObserver(size); ro3.observe(wrap);
    size();
    loop();
    return true;
  }
  function mk(cls, txt) { const d = document.createElement('div'); d.className = cls; d.textContent = txt; labWrap.appendChild(d); return d; }
  function size() {
    if (!R) return;
    const w = wrap.clientWidth, h = wrap.clientHeight; if (!w || !h) return;
    R.setSize(w, h, false); R.domElement.style.width = w + 'px'; R.domElement.style.height = h + 'px';
    cam.aspect = w / h; cam.setViewOffset(w, h, 0, h * offY, w, h);
  }
  const tmp = () => new THREE.Vector3();
  function placeLabels() {
    const w = wrap.clientWidth, h = wrap.clientHeight, dist = cam.position.distanceTo(ctl.target), v = tmp();
    for (const L of labels) {
      v.copy(L.pos).project(cam);
      const vis = v.z < 1 && v.x > -1.1 && v.x < 1.1 && v.y > -1.1 && v.y < 1.1 && (L.kind === 'c' || dist < 230);
      L.el.style.display = vis ? '' : 'none';
      if (vis) L.el.style.transform = `translate(${((v.x + 1) / 2 * w).toFixed(1)}px,${((1 - v.y) / 2 * h).toFixed(1)}px) translate(-50%,-50%)`;
    }
  }
  function loop() {
    raf = requestAnimationFrame(loop);
    if (document.hidden || !wrap.offsetParent) return;
    if (anim) {
      const t = Math.min(1, (performance.now() - anim.t0) / anim.d), e = t < 0.5 ? 2 * t * t : 1 - ((-2 * t + 2) ** 2) / 2;
      ctl.target.lerpVectors(anim.ft, anim.tt, e); cam.position.lerpVectors(anim.fp, anim.tp, e);
      if (t >= 1) anim = null;
    }
    ctl.update();
    R.render(scene, cam);
    placeLabels();
  }
  function flyTo(x, z, dist) {
    const tt = new THREE.Vector3(x * S, 0, z * S);
    const dir = cam.position.clone().sub(ctl.target).normalize();
    if (dir.y < 0.35) { dir.y = 0.6; dir.normalize(); }
    const tp = tt.clone().add(dir.multiplyScalar(dist));
    anim = { t0: performance.now(), d: 700, ft: ctl.target.clone(), tt, fp: cam.position.clone(), tp };
  }
  // sel: villa numbers to mark, dim(n): villas to fade
  function paint(fill, sel, dim, mix) {
    if (!R) return;
    for (const [n, o] of Object.entries(villaObjs)) {
      const parts = mix && mix(+n); bands(o, parts || null);
      o.roofMat.color.copy(resolve(parts ? '#ffffff' : fill(+n)));
      const isSel = sel.includes(+n), off = dim(+n);
      o.roofMat.opacity = off ? 0.3 : 1;
      o.g.position.y = isSel ? 0.6 : 0;
      o.g.scale.y = off ? 0.35 : 1;
    }
    pins.forEach((m, i) => {
      const o = villaObjs[sel[i]]; m.visible = !!o; if (!o) return;
      m.position.set(o.c[0] * S, 8.4, o.c[1] * S);
    });
  }
  return {
    ok, init, paint, hull,
    focusVilla(v) { const c = cen(v.poly); flyTo(c[0], c[1], 55); },
    focusCluster(vs) { const P = vs.flatMap(v => v.poly), xs = P.map(p => p[0]), ys = P.map(p => p[1]); const c = [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]; const ext = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * S; flyTo(c[0], c[1], Math.max(60, ext * 1.4)); },
    zoom(f) { if (!R) return; const d = cam.position.clone().sub(ctl.target).multiplyScalar(f); const tp = ctl.target.clone().add(d); anim = { t0: performance.now(), d: 300, ft: ctl.target.clone(), tt: ctl.target.clone(), fp: cam.position.clone(), tp }; },
    home(D) { const W = D.W * S, Hh = D.H * S; anim = { t0: performance.now(), d: 700, ft: ctl.target.clone(), tt: new THREE.Vector3(W / 2, 0, Hh / 2), fp: cam.position.clone(), tp: new THREE.Vector3(W / 2, 230, Hh / 2 + 260) }; },
    shift(y) { if (y !== offY) { offY = y; size(); } },
    resize: size,
    active: () => !!R
  };
})();
