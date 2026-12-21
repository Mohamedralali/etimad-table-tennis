// ============================================================
//  VIEW: Three.js arena, table, players, effects, cameras
// ============================================================
const BRAND = { navy: 0x07101f, panel: 0x0e1b33, line: 0x1f3254, orange: 0xff7a2a, ink: 0xeaf0fa, blue: 0x2f6bd8 };
const FONT = "'Rajdhani', 'Segoe UI', system-ui, sans-serif";

function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.encoding = THREE.sRGBEncoding; t.anisotropy = 4;
  t.userData = { canvas: c, ctx: g, draw };
  return t;
}
function redrawTex(t) { const u = t.userData; u.draw(u.ctx, u.canvas.width, u.canvas.height); t.needsUpdate = true; }
function radialTex(inner, outer) {
  return canvasTex(128, 128, (g, w, h) => {
    const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    gr.addColorStop(0, inner); gr.addColorStop(1, outer);
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
  });
}

const View = {
  renderer: null, scene: null, cam: null, rayCam: null,
  pad: {}, avatar: {}, arm: {}, ball: null, glow: null, shadow: null, marker: null,
  trail: null, trailPts: [], particles: null, rings: [], ledTex: [], jumbo: [], crowd: null, heads: null, crowdData: [],
  cheer: 0, shakeAmp: 0, time: 0, camMode: 'attract', camSide: 1, camBlend: 1, camFrom: null, followX: 0, replayLook: new THREE.Vector3(),
  // Which graphics level to run. 'auto' picks 'lite' when the browser has no real
  // graphics card (Citrix / remote desktops / VMs render 3D in software).
  detectGfx() {
    let renderer = '', soft = false;
    try {
      const c = document.createElement('canvas');
      const gl = c.getContext('webgl2') || c.getContext('webgl');
      if (!gl) soft = true;
      else {
        const ext = gl.getExtension('WEBGL_debug_renderer_info');
        renderer = String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
        soft = /swiftshader|llvmpipe|softpipe|software|basic render|microsoft basic|warp|mesa offscreen|vmware svga|citrix/i.test(renderer);
        const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
      }
    } catch (e) { soft = true; }
    this.gpuName = renderer; this.softGPU = soft;
    const want = settings.gfx;
    this.gfx = want === 'high' || want === 'fast' || want === 'lite' ? want : (soft ? 'lite' : 'high');
    return this.gfx;
  },
  init(canvas) {
    const gfx = this.detectGfx(), hi = gfx === 'high', lite = gfx === 'lite';
    if (THREE.ColorManagement) THREE.ColorManagement.legacyMode = false;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: hi, powerPreference: 'high-performance' });
    const dpr = window.devicePixelRatio || 1;
    // adaptive resolution: start at the level's ceiling, drop if frames are slow, recover when fast
    this.prMax = hi ? Math.min(dpr, 1.75) : lite ? Math.min(dpr, 0.8) : Math.min(dpr, 1);
    this.prMin = lite ? 0.3 : 0.5;
    this.pr = lite ? Math.min(this.prMax, 0.55) : this.prMax;
    this.prCeil = this.prMax; this.fpsT = 0; this.fpsN = 0; this.fps = 60; this.fpsGood = 0;
    r.setPixelRatio(this.pr);
    r.outputEncoding = THREE.sRGBEncoding;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    r.shadowMap.enabled = !lite; r.shadowMap.type = hi ? THREE.PCFSoftShadowMap : THREE.BasicShadowMap;
    this.lite = lite;
    document.body.classList.toggle('lite', lite);
    const sc = this.scene = new THREE.Scene();
    sc.background = new THREE.Color(0x050b16);
    sc.fog = new THREE.Fog(0x050b16, 14, 34);
    this.cam = new THREE.PerspectiveCamera(52, 1, 0.03, 120);
    this.rayCam = new THREE.PerspectiveCamera(52, 1, 0.03, 120);
    this.buildLights(hi); this.buildArena(); this.buildTable();
    this.pad[1] = this.makePaddle(0xd62839); this.pad[-1] = this.makePaddle(0xd62839);
    this.avatar[1] = this.makeAvatar(0x3fa9f5); this.avatar[-1] = this.makeAvatar(BRAND.orange);
    this.buildBall(); this.buildFx();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  },
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    for (const c of [this.cam, this.rayCam]) { c.aspect = w / h; c.fov = w / h < 1.2 ? 64 : 52; c.updateProjectionMatrix(); }
  },
  buildLights(hi) {
    const sc = this.scene;
    sc.add(new THREE.HemisphereLight(0x9fc0ff, 0x1a2338, 1.25));
    const spot = new THREE.SpotLight(0xffffff, 3.2, 18, 0.62, 0.55, 1.1);
    spot.position.set(0, 6.2, 0.4); spot.target.position.set(0, TY, 0);
    spot.castShadow = true; spot.shadow.mapSize.set(hi ? 2048 : 1024, hi ? 2048 : 1024);
    spot.shadow.camera.near = 2; spot.shadow.camera.far = 9; spot.shadow.bias = -0.0006;
    sc.add(spot, spot.target);
    const o = new THREE.PointLight(BRAND.orange, 1.1, 16, 1.6); o.position.set(-4.5, 3.2, -5); sc.add(o);
    const b = new THREE.PointLight(0x3a7bff, 1.0, 16, 1.6); b.position.set(4.5, 3.2, 5); sc.add(b);
    const fill = new THREE.DirectionalLight(0xbcd2ff, 0.8); fill.position.set(2, 4, 6); sc.add(fill);
  },
  buildArena() {
    const sc = this.scene;
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x08101f, roughness: 0.9 }));
    floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; sc.add(floor);
    const courtTex = canvasTex(512, 896, (g, w, h) => {
      g.fillStyle = '#122441'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,0.035)'; g.lineWidth = 2;
      for (let x = 0; x < w; x += 32) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, h); g.stroke(); }
      for (let y = 0; y < h; y += 32) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
      g.strokeStyle = 'rgba(255,122,42,0.55)'; g.lineWidth = 6; g.strokeRect(10, 10, w - 20, h - 20);
      g.save(); g.translate(w / 2, h / 2); g.rotate(-Math.PI / 2);
      g.fillStyle = 'rgba(255,255,255,0.05)'; g.font = `700 120px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText('ETIMAD', 0, 0); g.restore();
    });
    this.courtTex = courtTex;
    const court = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 12.6), new THREE.MeshStandardMaterial({ map: courtTex, roughness: 0.55, metalness: 0.1 }));
    court.rotation.x = -Math.PI / 2; court.position.y = 0.002; court.receiveShadow = true; sc.add(court);

    // LED barriers around the court
    const led = () => {
      const t = canvasTex(1024, 64, (g, w, h) => {
        const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0b1a33'); gr.addColorStop(1, '#050c19');
        g.fillStyle = gr; g.fillRect(0, 0, w, h);
        g.textBaseline = 'middle'; g.font = `700 40px ${FONT}`;
        let x = 16;
        for (let i = 0; i < 2; i++) {
          g.fillStyle = '#ff7a2a'; g.fillText('ETIMAD', x, h / 2 + 2); x += g.measureText('ETIMAD').width + 22;
          g.fillStyle = '#eaf0fa'; const s = 'TABLE TENNIS TOUR  ·  IDEX EDITION  ·'; g.fillText(s, x, h / 2 + 2); x += g.measureText(s).width + 22;
        }
        g.fillStyle = 'rgba(255,122,42,0.9)'; g.fillRect(0, 0, w, 3); g.fillRect(0, h - 3, w, 3);
      });
      t.wrapS = THREE.RepeatWrapping; return t;
    };
    const barrier = (len, x, z, ry) => {
      const t = led(); t.repeat.x = len / 4.2; this.ledTex.push(t);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(len, 0.62), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
      m.position.set(x, 0.36, z); m.rotation.y = ry; sc.add(m);
      const back = new THREE.Mesh(new THREE.BoxGeometry(len, 0.72, 0.08), new THREE.MeshStandardMaterial({ color: 0x0a1426, roughness: 0.7 }));
      back.position.set(x - Math.sin(ry) * 0.05, 0.36, z - Math.cos(ry) * 0.05); back.rotation.y = ry; back.castShadow = true; sc.add(back);
    };
    barrier(12.4, -3.7, 0, Math.PI / 2); barrier(12.4, 3.7, 0, -Math.PI / 2);
    barrier(7.4, 0, -6.4, 0); barrier(7.4, 0, 6.4, Math.PI);

    // jumbotrons at both ends (live score)
    for (const s of [1, -1]) {
      const t = canvasTex(1024, 400, (g, w, h) => this.drawJumbo(g, w, h));
      const screen = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 2.8), new THREE.MeshBasicMaterial({ map: t, toneMapped: false }));
      screen.position.set(0, 3.9, s * 10.2); screen.rotation.y = s > 0 ? Math.PI : 0; sc.add(screen);
      const frame = new THREE.Mesh(new THREE.BoxGeometry(7.5, 3.1, 0.2), new THREE.MeshStandardMaterial({ color: 0x0b1424, roughness: 0.6, metalness: 0.4 }));
      frame.position.set(0, 3.9, s * 10.32); sc.add(frame);
      this.jumbo.push(t);
    }
    // overhead light bars
    const barMat = new THREE.MeshBasicMaterial({ color: 0xdfe9ff, toneMapped: false });
    for (const x of [-1.6, 1.6]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.05, 7), barMat); bar.position.set(x, 6.4, 0); sc.add(bar); }
    const ringMat = new THREE.MeshBasicMaterial({ color: BRAND.orange, toneMapped: false });
    const ring = new THREE.Mesh(new THREE.TorusGeometry(5.2, 0.035, 8, 96), ringMat); ring.rotation.x = Math.PI / 2; ring.position.y = 6.6; sc.add(ring);

    // stands and crowd
    const standMat = new THREE.MeshStandardMaterial({ color: 0x0b1730, roughness: 0.85 });
    const people = [];
    for (const s of [-1, 1]) {
      for (let r = 0; r < 6; r++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.42 * (r + 1), 13), standMat);
        step.position.set(s * (4.7 + r * 0.75), 0.21 * (r + 1), 0); step.receiveShadow = true; sc.add(step);
        for (let z = -6.1; z <= 6.1; z += 0.56) if (Math.random() > (this.lite ? 0.55 : 0.14)) people.push([s * (4.75 + r * 0.75), 0.42 * (r + 1), z + rand(-0.06, 0.06), s > 0 ? -Math.PI / 2 : Math.PI / 2]);
      }
      for (let r = 0; r < 3; r++) {
        const step = new THREE.Mesh(new THREE.BoxGeometry(8.4, 0.42 * (r + 1), 0.75), standMat);
        step.position.set(0, 0.21 * (r + 1), s * (7.1 + r * 0.75)); sc.add(step);
        for (let x = -3.9; x <= 3.9; x += 0.56) if (Math.random() > (this.lite ? 0.55 : 0.18)) people.push([x + rand(-0.06, 0.06), 0.42 * (r + 1), s * (7.15 + r * 0.75), s > 0 ? Math.PI : 0]);
      }
    }
    const n = people.length;
    const body = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.17, 0.32, this.lite ? 1 : 3, this.lite ? 5 : 8), new THREE.MeshStandardMaterial({ roughness: 0.8 }), n);
    const head = new THREE.InstancedMesh(new THREE.SphereGeometry(0.105, this.lite ? 6 : 10, this.lite ? 4 : 8), new THREE.MeshStandardMaterial({ roughness: 0.7 }), n);
    const pal = [0xf2f2ee, 0xf2f2ee, 0xeeeeea, 0x1b2b4a, 0x22314f, 0x101826, 0xff7a2a, 0x3a6fd8, 0x8b1e2d, 0x2a8c6b];
    const skin = [0xc89a74, 0xa87652, 0x8a5c3c, 0xe0b48e];
    const c = new THREE.Color();
    people.forEach((p, i) => {
      this.crowdData.push({ x: p[0], y: p[1], z: p[2], ry: p[3], ph: Math.random() * 6.28, sp: rand(7, 11), amp: rand(0.6, 1.2) });
      body.setColorAt(i, c.setHex(pick(pal))); head.setColorAt(i, c.setHex(pick(skin)));
    });
    this.crowd = body; this.heads = head; sc.add(body, head);
    this.updateCrowd(0, true);
  },
  updateCrowd(dt, force) {
    if (!this.crowd) return;
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1), e = new THREE.Euler();
    const ch = this.cheer, t = this.time;
    if (!force && ch < 0.01 && (this._idleT = (this._idleT || 0) + dt) < 0.12) return;
    this._idleT = 0;
    this.crowdData.forEach((p, i) => {
      const bob = ch * p.amp * Math.max(0, Math.sin(t * p.sp + p.ph)) * 0.16 + Math.sin(t * 1.3 + p.ph) * 0.006;
      e.set(0, p.ry, 0); q.setFromEuler(e);
      m.compose(v.set(p.x, p.y + 0.33 + bob, p.z), q, one); this.crowd.setMatrixAt(i, m);
      m.compose(v.set(p.x, p.y + 0.72 + bob, p.z), q, one); this.heads.setMatrixAt(i, m);
    });
    this.crowd.instanceMatrix.needsUpdate = true; this.heads.instanceMatrix.needsUpdate = true;
  },
  jumboInfo: { a: 'ETIMAD', b: 'IDEX', sa: 0, sb: 0, ga: 0, gb: 0, flash: '', sub: 'TABLE TENNIS TOUR' },
  drawJumbo(g, w, h) {
    const J = this.jumboInfo;
    const gr = g.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, '#0c1c3a'); gr.addColorStop(1, '#050b16');
    g.fillStyle = gr; g.fillRect(0, 0, w, h);
    g.fillStyle = '#ff7a2a'; g.fillRect(0, 0, w, 62);
    g.fillStyle = '#140800'; g.font = `700 42px ${FONT}`; g.textAlign = 'left'; g.textBaseline = 'middle';
    g.fillText('ETIMAD', 26, 33);
    g.textAlign = 'right'; g.fillText('IDEX EDITION', w - 26, 33);
    g.textAlign = 'center'; g.fillStyle = '#eaf0fa';
    if (J.flash) {
      g.font = `700 150px ${FONT}`; g.fillStyle = '#ff7a2a'; g.fillText(J.flash, w / 2, 222);
    } else {
      g.font = `600 46px ${FONT}`; g.fillStyle = '#9fb0cc';
      g.fillText(J.a, w * 0.25, 112); g.fillText(J.b, w * 0.75, 112);
      g.font = `700 160px ${FONT}`; g.fillStyle = '#eaf0fa';
      g.fillText(String(J.sa), w * 0.25, 228); g.fillText(String(J.sb), w * 0.75, 228);
      g.fillStyle = '#ff7a2a'; g.font = `700 64px ${FONT}`; g.fillText(`${J.ga} – ${J.gb}`, w / 2, 222);
      g.font = `600 26px ${FONT}`; g.fillStyle = '#9fb0cc'; g.fillText('GAMES', w / 2, 168);
    }
    g.font = `600 34px ${FONT}`; g.fillStyle = '#9fb0cc'; g.fillText(J.sub, w / 2, 352);
    g.strokeStyle = 'rgba(255,255,255,0.05)'; g.lineWidth = 1;
    for (let y = 64; y < h; y += 4) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y); g.stroke(); }
  },
  setJumbo(info) { Object.assign(this.jumboInfo, info); this.jumbo.forEach(redrawTex); },
  flashJumbo(text, ms) {
    this.setJumbo({ flash: text }); clearTimeout(this._jt);
    this._jt = setTimeout(() => this.setJumbo({ flash: '' }), ms || 1600);
  },
  refreshTextures() { this.ledTex.forEach(redrawTex); this.jumbo.forEach(redrawTex); redrawTex(this.courtTex); },
  buildTable() {
    const sc = this.scene, grp = new THREE.Group();
    const top = new THREE.Mesh(new THREE.BoxGeometry(2 * HW, 0.03, 2 * HL), new THREE.MeshStandardMaterial({ color: 0x1a45a2, roughness: 0.66, metalness: 0.02 }));
    top.position.y = TY - 0.015; top.receiveShadow = true; top.castShadow = true; grp.add(top);
    const white = new THREE.MeshStandardMaterial({ color: 0xf4f6fb, roughness: 0.5 });
    const line = (w, d, x, z) => { const l = new THREE.Mesh(new THREE.BoxGeometry(w, 0.002, d), white); l.position.set(x, TY + 0.001, z); l.receiveShadow = true; grp.add(l); };
    line(0.02, 2 * HL, -HW + 0.01, 0); line(0.02, 2 * HL, HW - 0.01, 0);
    line(2 * HW, 0.02, 0, -HL + 0.01); line(2 * HW, 0.02, 0, HL - 0.01);
    line(0.004, 2 * HL, 0, 0);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(2 * HW + 0.01, 0.035, 2 * HL + 0.01), new THREE.MeshStandardMaterial({ color: 0x0b1f4d, roughness: 0.6 }));
    edge.position.y = TY - 0.033; grp.add(edge);
    const legMat = new THREE.MeshStandardMaterial({ color: 0x1a1f2b, roughness: 0.4, metalness: 0.7 });
    for (const x of [-HW + 0.18, HW - 0.18]) for (const z of [-HL + 0.35, HL - 0.35]) {
      const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, TY - 0.05, 0.05), legMat); leg.position.set(x, (TY - 0.05) / 2, z); leg.castShadow = true; grp.add(leg);
    }
    const brace = new THREE.Mesh(new THREE.BoxGeometry(2 * HW - 0.3, 0.06, 0.05), legMat); brace.position.set(0, 0.3, 0); grp.add(brace);
    const orangeStrip = new THREE.Mesh(new THREE.BoxGeometry(2 * HW + 0.012, 0.012, 2 * HL + 0.012), new THREE.MeshBasicMaterial({ color: BRAND.orange, toneMapped: false }));
    orangeStrip.position.y = TY - 0.05; grp.add(orangeStrip);
    // net
    const netTex = canvasTex(64, 64, (g, w, h) => {
      g.clearRect(0, 0, w, h); g.strokeStyle = 'rgba(235,240,250,0.55)'; g.lineWidth = 2;
      for (let i = 0; i <= w; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, h); g.stroke(); g.beginPath(); g.moveTo(0, i); g.lineTo(w, i); g.stroke(); }
    });
    netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping; netTex.repeat.set(26, 2);
    const net = new THREE.Mesh(new THREE.PlaneGeometry(2 * (HW + NOV), NH), new THREE.MeshStandardMaterial({ map: netTex, transparent: true, side: THREE.DoubleSide, depthWrite: false, color: 0x111111, emissive: 0x222222 }));
    net.position.set(0, TY + NH / 2, 0); grp.add(net);
    const tape = new THREE.Mesh(new THREE.BoxGeometry(2 * (HW + NOV), 0.016, 0.006), white); tape.position.set(0, TY + NH, 0); grp.add(tape);
    for (const x of [-(HW + NOV), HW + NOV]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.025, NH + 0.03, 0.03), legMat); post.position.set(x, TY + NH / 2, 0); grp.add(post); }
    sc.add(grp);
  },
  makePaddle(rubber) {
    const g = new THREE.Group(); g.rotation.order = 'YXZ';
    const wood = new THREE.MeshStandardMaterial({ color: 0xc8955a, roughness: 0.6 });
    const blade = new THREE.Mesh(new THREE.CylinderGeometry(0.078, 0.078, 0.007, 40), wood);
    blade.rotation.x = Math.PI / 2; blade.scale.set(0.95, 1, 1.06); g.add(blade);
    const red = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.004, 40), new THREE.MeshStandardMaterial({ color: rubber, roughness: 0.75, transparent: true }));
    red.rotation.x = Math.PI / 2; red.scale.set(0.95, 1, 1.06); red.position.z = 0.0055; g.add(red);
    const black = new THREE.Mesh(new THREE.CylinderGeometry(0.076, 0.076, 0.004, 40), new THREE.MeshStandardMaterial({ color: 0x111317, roughness: 0.8, transparent: true }));
    black.rotation.x = Math.PI / 2; black.scale.set(0.95, 1, 1.06); black.position.z = -0.0055; g.add(black);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.027, 0.1, 0.024), new THREE.MeshStandardMaterial({ color: 0x8a5a2b, roughness: 0.55 }));
    handle.position.y = -0.125; g.add(handle);
    const cap = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.012, 0.027), new THREE.MeshBasicMaterial({ color: BRAND.orange, toneMapped: false }));
    cap.position.y = -0.175; g.add(cap);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    g.userData.mats = [red.material, black.material];
    this.scene.add(g); return g;
  },
  makeAvatar(color) {
    const g = new THREE.Group();
    const metal = new THREE.MeshStandardMaterial({ color: 0x1a2742, roughness: 0.35, metalness: 0.7 });
    const glowM = new THREE.MeshBasicMaterial({ color, toneMapped: false });
    const white = new THREE.MeshStandardMaterial({ color: 0xe8edf5, roughness: 0.3, metalness: 0.2 });
    const base = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.022, 8, 40), glowM); base.rotation.x = Math.PI / 2; base.position.y = 0.32; g.add(base);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.12, 0.08, 24), metal); disc.position.y = 0.4; g.add(disc);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 0.5, 6, 18), metal); body.position.y = 0.98; g.add(body);
    const chest = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.02), glowM); chest.position.set(0, 1.12, 0.165); g.add(chest);
    const sh = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.36, 4, 10), white); sh.rotation.z = Math.PI / 2; sh.position.y = 1.32; g.add(sh);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 24, 18), white); head.position.y = 1.6; g.add(head);
    const visor = new THREE.Mesh(new THREE.CylinderGeometry(0.133, 0.133, 0.05, 24, 1, true, -1.1, 2.2), glowM); visor.position.y = 1.61; g.add(visor);
    const leftArm = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 0.38, 4, 8), white); leftArm.position.set(0.26, 1.08, 0.02); leftArm.rotation.z = 0.25; g.add(leftArm);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; });
    g.userData = { glowM, base };
    const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.035, 1, 4, 8), white); arm.castShadow = true;
    this.scene.add(g, arm);
    g.userData.arm = arm;
    return g;
  },
  setAvatarColor(side, color) { this.avatar[side].userData.glowM.color.setHex(color); },
  buildBall() {
    const sc = this.scene;
    this.ballMat = new THREE.MeshStandardMaterial({ color: 0xfffaf0, emissive: 0xffffff, emissiveIntensity: 0.18, roughness: 0.35 });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(R, 20, 14), this.ballMat); sc.add(this.ball);
    this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: radialTex('rgba(255,255,255,0.9)', 'rgba(255,255,255,0)'), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.45 }));
    this.glow.scale.set(0.1, 0.1, 1); sc.add(this.glow);
    this.shadow = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: radialTex('rgba(0,0,0,0.75)', 'rgba(0,0,0,0)'), transparent: true, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2; sc.add(this.shadow);
    this.marker = new THREE.Mesh(new THREE.RingGeometry(0.04, 0.055, 32), new THREE.MeshBasicMaterial({ color: BRAND.orange, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
    this.marker.rotation.x = -Math.PI / 2; this.marker.position.y = TY + 0.003; sc.add(this.marker);
    // trail ribbon
    const N = 26; this.trailN = N;
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
    const ind = []; for (let i = 0; i < N - 1; i++) { const a = i * 2; ind.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    geo.setIndex(ind);
    this.trail = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }));
    this.trail.frustumCulled = false; sc.add(this.trail);
    this.trailColor = new THREE.Color(0xffffff);
  },
  buildFx() {
    const N = 320; this.pN = N; this.pData = [];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
    this.particles = new THREE.Points(geo, new THREE.PointsMaterial({ size: 0.035, map: radialTex('rgba(255,255,255,1)', 'rgba(255,255,255,0)'), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true, toneMapped: false }));
    this.particles.frustumCulled = false; this.scene.add(this.particles);
    for (let i = 0; i < N; i++) this.pData.push({ life: 0 });
    for (let i = 0; i < 6; i++) {
      const r = new THREE.Mesh(new THREE.RingGeometry(0.03, 0.045, 32), new THREE.MeshBasicMaterial({ color: BRAND.orange, transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));
      r.rotation.x = -Math.PI / 2; r.userData.life = 0; this.scene.add(r); this.rings.push(r);
    }
  },
  burst(p, n, color, speed, life) {
    const c = new THREE.Color(color);
    for (let k = 0; k < n; k++) {
      const d = this.pData.find(q => q.life <= 0); if (!d) break;
      const th = Math.random() * Math.PI * 2, ph = Math.random() * Math.PI;
      const sp = speed * rand(0.3, 1);
      d.x = p[0]; d.y = p[1]; d.z = p[2];
      d.vx = Math.cos(th) * Math.sin(ph) * sp; d.vy = Math.abs(Math.cos(ph)) * sp + 0.5; d.vz = Math.sin(th) * Math.sin(ph) * sp;
      d.life = d.max = life * rand(0.6, 1); d.r = c.r; d.g = c.g; d.b = c.b;
    }
  },
  ringAt(p, color) {
    const r = this.rings.find(q => q.userData.life <= 0) || this.rings[0];
    r.position.set(p[0], p[1] < TY ? 0.004 : TY + 0.004, p[2]); r.userData.life = 0.45; r.material.color.setHex(color || BRAND.orange);
  },
  shake(a) { if (settings.shake) this.shakeAmp = Math.max(this.shakeAmp, a); },
  // ---------- per-frame ----------
  update(dt, S) {
    this.time += dt;
    for (const t of this.ledTex) t.offset.x = (t.offset.x + dt * 0.035) % 1;
    this.cheer = Math.max(0, this.cheer - dt * 0.45);
    this.updateCrowd(dt);
    // ball
    const b = S.ball;
    this.ball.visible = this.glow.visible = this.shadow.visible = S.ballVisible;
    if (S.ballVisible) {
      this.ball.position.set(b[0], b[1], b[2]); this.glow.position.copy(this.ball.position);
      const overTable = Math.abs(b[0]) < HW && Math.abs(b[2]) < HL && b[1] >= TY;
      const base = overTable ? TY + 0.002 : 0.003;
      const hgt = Math.max(0, b[1] - base), s = 0.05 + hgt * 0.05;
      this.shadow.position.set(b[0], base, b[2]); this.shadow.scale.set(s, s, 1);
      this.shadow.material.opacity = clamp(1 - hgt * 0.5, 0.25, 1);
      this.ballMat.emissive.setHex(S.boost ? BRAND.orange : 0xffffff);
      this.ballMat.emissiveIntensity = S.boost ? 1.2 : 0.18;
      this.glow.material.color.setHex(S.boost ? BRAND.orange : 0xffffff);
      this.glow.scale.setScalar(S.boost ? 0.22 : 0.1);
      if (S.boost && Math.random() < 0.7) this.burst(b, 1, Math.random() < 0.5 ? 0xff7a2a : 0xffd27a, 0.25, 0.35);
    }
    this.updateTrail(S);
    // particles
    const pos = this.particles.geometry.attributes.position.array, col = this.particles.geometry.attributes.color.array;
    for (let i = 0; i < this.pN; i++) {
      const d = this.pData[i];
      if (d.life > 0) {
        d.life -= dt; d.vy -= 4 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt;
        const k = Math.max(0, d.life / d.max);
        pos[i * 3] = d.x; pos[i * 3 + 1] = d.y; pos[i * 3 + 2] = d.z;
        col[i * 3] = d.r * k; col[i * 3 + 1] = d.g * k; col[i * 3 + 2] = d.b * k;
      } else { pos[i * 3 + 1] = -50; }
    }
    this.particles.geometry.attributes.position.needsUpdate = true; this.particles.geometry.attributes.color.needsUpdate = true;
    for (const r of this.rings) {
      if (r.userData.life > 0) {
        r.userData.life -= dt; const k = 1 - r.userData.life / 0.45;
        r.scale.setScalar(1 + k * 3.2); r.material.opacity = (1 - k) * 0.9;
      } else r.material.opacity = 0;
    }
    // landing marker
    if (S.marker) { this.marker.position.x = S.marker[0]; this.marker.position.z = S.marker[2]; this.marker.material.opacity = Math.min(0.85, this.marker.material.opacity + dt * 6); this.marker.scale.setScalar(1 + Math.sin(this.time * 14) * 0.08); }
    else this.marker.material.opacity = Math.max(0, this.marker.material.opacity - dt * 4);
    // paddles & avatars
    for (const s of [1, -1]) this.updatePlayer(s, S.pads[s], S);
    this.updateCamera(dt, S);
    this.renderer.render(this.scene, this.cam);
    this.adaptRes(dt);
  },
  // Keep the game smooth on slow machines: measure frame rate and scale the render resolution.
  adaptRes(dt) {
    if (document.hidden || dt <= 0) return;
    this.fpsT += dt; this.fpsN++;
    if (this.fpsT < 1.5) return;
    const fps = this.fps = this.fpsN / this.fpsT; this.fpsT = 0; this.fpsN = 0;
    let pr = this.pr;
    // Auto mode safety net: already at the lowest resolution and still slow -> shadows off, crowd stops idling
    if (fps < 30 && pr <= this.prMin + 0.001 && settings.gfx === 'auto' && this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.enabled = false;
      this.scene.traverse(o => { if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => { m.needsUpdate = true; }); });
      this.lite = true; this.prMin = 0.3; document.body.classList.add('lite');
      return;
    }
    if (fps < 38 && pr > this.prMin) {
      if (this.fpsGood > 0) this.prCeil = pr * 0.98; // just went up and it got slow: stay below this
      pr = Math.max(this.prMin, pr * (fps < 22 ? 0.7 : 0.85)); this.fpsGood = 0;
    } else if (fps > 54 && pr < Math.min(this.prMax, this.prCeil)) {
      if (++this.fpsGood >= 2) pr = Math.min(this.prMax, this.prCeil, pr * 1.12);
    } else this.fpsGood = 0;
    if (Math.abs(pr - this.pr) > 0.005) { this.pr = pr; this.renderer.setPixelRatio(pr); this.resize(); }
  },
  updateTrail(S) {
    const N = this.trailN, pts = this.trailPts;
    if (S.ballVisible && S.trail) { pts.unshift([S.ball[0], S.ball[1], S.ball[2]]); if (pts.length > N) pts.pop(); }
    else if (pts.length) pts.pop();
    const pa = this.trail.geometry.attributes.position.array, ca = this.trail.geometry.attributes.color.array;
    const camPos = this.cam.position;
    const col = S.boost ? [1, 0.32, 0.04] : (S.speedy ? [1, 0.7, 0.4] : [0.55, 0.7, 1]);
    const width = S.boost ? 0.018 : 0.009, gain = S.boost ? 0.75 : 1;
    for (let i = 0; i < N; i++) {
      const p = pts[Math.min(i, pts.length - 1)] || [0, -50, 0];
      const q = pts[Math.min(i + 1, pts.length - 1)] || p;
      let dx = p[0] - q[0], dy = p[1] - q[1], dz = p[2] - q[2];
      const vx = camPos.x - p[0], vy = camPos.y - p[1], vz = camPos.z - p[2];
      let nx = dy * vz - dz * vy, ny = dz * vx - dx * vz, nz = dx * vy - dy * vx;
      const l = Math.hypot(nx, ny, nz) || 1; const w = width * (1 - i / N);
      nx = nx / l * w; ny = ny / l * w; nz = nz / l * w;
      const near = clamp((Math.hypot(vx, vy, vz) - 0.7) / 0.9, 0, 1);
      const k = i < pts.length ? Math.pow(1 - i / N, 1.8) * 0.7 * gain * near : 0;
      pa.set([p[0] + nx, p[1] + ny, p[2] + nz, p[0] - nx, p[1] - ny, p[2] - nz], i * 6);
      ca.set([col[0] * k, col[1] * k, col[2] * k, col[0] * k, col[1] * k, col[2] * k], i * 6);
    }
    this.trail.geometry.attributes.position.needsUpdate = true; this.trail.geometry.attributes.color.needsUpdate = true;
  },
  updatePlayer(s, P, S) {
    const pad = this.pad[s], av = this.avatar[s];
    pad.position.set(P.x, P.y, P.z);
    const sw = P.swing || 0; // -1..1 animated swing
    pad.rotation.y = (s > 0 ? Math.PI : 0) + sw * 0.9 * s;
    pad.rotation.x = -0.32 - Math.abs(sw) * 0.25;
    const fore = (P.x - (P.bodyX != null ? P.bodyX : P.x)) * s >= 0 ? 1 : -1;
    pad.rotation.z = 0.35 * fore * s;
    const firstPerson = (this.camMode === 'player' && this.camSide === s);
    for (const m of pad.userData.mats) m.opacity = firstPerson ? 0.92 : 1;
    av.visible = av.userData.arm.visible = !firstPerson && S.showAvatars;
    if (!av.visible) return;
    av.position.set(P.bodyX, Math.sin(this.time * 2.2 + s) * 0.02, P.bodyZ);
    av.rotation.y = s > 0 ? Math.PI : 0;
    av.rotation.z = clamp((P.x - P.bodyX) * 0.15, -0.12, 0.12) * s;
    // arm from right shoulder to the paddle handle
    const sh = new THREE.Vector3(-0.22, 1.32, 0.02).applyMatrix4(av.matrixWorld.compose(av.position, av.quaternion, av.scale));
    const hand = new THREE.Vector3(0, -0.15, 0).applyQuaternion(pad.quaternion).add(pad.position);
    const dir = hand.clone().sub(sh), len = dir.length();
    const arm = av.userData.arm;
    arm.position.copy(sh).addScaledVector(dir, 0.5);
    arm.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    arm.scale.set(1, Math.max(0.2, len - 0.07) / 1.07, 1);
  },
  playerPose(side, x, pos, look) {
    pos.set(x * 0.22, TY + 0.8, side * (HL + 1.78));
    look.set(x * 0.08, TY - 0.04, -side * 0.6);
  },
  setRayCam(side) {
    const p = new THREE.Vector3(), l = new THREE.Vector3();
    this.playerPose(side, 0, p, l);
    this.rayCam.position.copy(p); this.rayCam.lookAt(l); this.rayCam.updateMatrixWorld();
  },
  setCam(mode, side, blend) {
    if (blend) { this.camFrom = { pos: this.cam.position.clone(), q: this.cam.quaternion.clone() }; this.camBlend = 0; }
    this.camMode = mode; if (side) this.camSide = side;
    if (mode === 'player') this.setRayCam(this.camSide);
  },
  updateCamera(dt, S) {
    const pos = new THREE.Vector3(), look = new THREE.Vector3();
    if (this.camMode === 'player') {
      this.followX = lerp(this.followX, S.pads[this.camSide].x, damp(3, dt));
      this.playerPose(this.camSide, this.followX, pos, look);
    } else if (this.camMode === 'replay') {
      const b = S.ball;
      this.replayLook.lerp(new THREE.Vector3(clamp(b[0] * 0.6, -0.8, 0.8), clamp(b[1] * 0.7 + TY * 0.3, TY, TY + 0.6), clamp(b[2] * 0.85, -2.2, 2.2)), damp(6, dt));
      pos.set(3.2, 1.7, clamp(b[2] * 0.45, -1.4, 1.4)); look.copy(this.replayLook);
    } else if (this.camMode === 'side') {
      // two players, one screen: broadcast view from the side, player 1 on the left
      this.followZ = lerp(this.followZ || 0, clamp(S.ball[2], -1.4, 1.4) * 0.22, damp(1.6, dt));
      const wide = this.cam.aspect < 1.5 ? 1.18 : 1;
      pos.set(2.78 * wide, 3.6 * wide, this.followZ); look.set(-0.25, TY - 0.05, this.followZ * 0.5);
    } else if (this.camMode === 'trophy') {
      const a = this.time * 0.25; pos.set(Math.sin(a) * 3.6, 1.7, Math.cos(a) * 3.6); look.set(0, TY + 0.3, 0);
    } else if (this.showcase) {
      // TV-style cuts between broadcast angles
      const shot = Math.floor(this.time / 7) % 4, b = S.ball;
      if (shot === 0) { const a = this.time * 0.12; pos.set(Math.sin(a) * 5.2, 2.2, Math.cos(a) * 5.2); look.set(0, TY, 0); }
      else if (shot === 1) { pos.set(3.1, 1.5, 0); look.set(clamp(b[0], -0.6, 0.6) * 0.5, TY + 0.1, clamp(b[2], -1.6, 1.6) * 0.7); }
      else if (shot === 2) { pos.set(0.3, TY + 1.1, HL + 2.6); look.set(0, TY, -0.8); }
      else { pos.set(0, 5.2, 0.01); look.set(0, TY, 0); }
    } else {
      const a = this.time * 0.07; pos.set(Math.sin(a) * 6.8, 2.9 + Math.sin(this.time * 0.13) * 0.4, Math.cos(a) * 6.8); look.set(0, TY - 0.1, 0);
    }
    this.cam.position.copy(pos); this.cam.lookAt(look);
    if (this.camBlend < 1 && this.camFrom) {
      this.camBlend = Math.min(1, this.camBlend + dt / 1.4);
      const k = this.camBlend * this.camBlend * (3 - 2 * this.camBlend);
      this.cam.position.lerpVectors(this.camFrom.pos, pos, k);
      this.cam.quaternion.slerpQuaternions(this.camFrom.q, this.cam.quaternion.clone(), k);
    }
    if (this.shakeAmp > 0.0005) {
      this.cam.position.x += (Math.random() - 0.5) * this.shakeAmp;
      this.cam.position.y += (Math.random() - 0.5) * this.shakeAmp;
      this.shakeAmp *= Math.exp(-dt * 9);
    }
  },
  // pointer -> point on the paddle plane, in world coordinates
  pointerToWorld(nx, ny) {
    const rc = new THREE.Raycaster(); rc.setFromCamera(new THREE.Vector2(nx, ny), this.rayCam);
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -(TY + 0.12));
    const hit = new THREE.Vector3();
    if (!rc.ray.intersectPlane(plane, hit)) return null;
    return hit;
  }
};
