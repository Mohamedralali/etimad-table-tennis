// ============================================================
//  GAME: paddles, controllers, rally rules, match scoring, flow
// ============================================================
function makePad(side) {
  return { side, x: 0, y: TY + 0.18, z: side * (HL + 0.45), vxS: 0, vzS: 0, prevRel: null, swing: 0, swingT: 0, swingDir: 1, bodyX: -side * 0.3, bodyZ: side * (HL + 0.85), lockX: null, snapT: 0, snapX: 0, snapY: 0 };
}
function padDepth(p) { return p.z * p.side; }
function padFollowY(g, p, dt) {
  const r = g.rally; let yT = TY + 0.2;
  if (r.state === 'live' && r.ruling && r.ruling.hitter === -p.side && !r.ruling.decided) {
    if (Math.abs(r.ball[2] - p.z) < 1.7) yT = clamp(r.ball[1], TY - 0.12, TY + 0.9);
  } else if ((r.state === 'hold' || r.state === 'toss') && r.server === p.side) yT = TY + 0.12;
  p.y = lerp(p.y, yT, damp(14, dt));
}
function padPhysics(p, nx, nz, dt) {
  const vx = (nx - p.x) / Math.max(dt, 1e-3), vz = (nz - p.z) / Math.max(dt, 1e-3);
  p.vxS = lerp(p.vxS, vx, damp(22, dt)); p.vzS = lerp(p.vzS, vz, damp(22, dt));
  p.x = nx; p.z = nz;
  p.bodyX = lerp(p.bodyX, clamp(p.x - p.side * 0.3, -1.4, 1.4), damp(7, dt));
  p.bodyZ = lerp(p.bodyZ, p.side * (padDepth(p) + 0.42), damp(7, dt));
  if (p.swingT > 0) { p.swingT -= dt; const k = 1 - Math.max(0, p.swingT) / 0.3; p.swing = Math.sin(k * Math.PI) * p.swingDir; } else p.swing = 0;
}
function clampPad(side, x, d, serving) {
  return [clamp(x, -PAD_XMAX, PAD_XMAX), clamp(d, serving ? HL + 0.1 : PAD_DMIN, PAD_DMAX)];
}

// ---------------- input ----------------
const Input = {
  nx: 0, ny: -0.35, clicks: 0, keys: {}, downAt: {},
  init(el) {
    const mv = e => { const r = el.getBoundingClientRect(); this.nx = ((e.clientX - r.left) / r.width) * 2 - 1; this.ny = -((e.clientY - r.top) / r.height) * 2 + 1; };
    el.addEventListener('pointermove', mv);
    el.addEventListener('pointerdown', e => { mv(e); this.clicks++; Sfx.init(); });
    window.addEventListener('keydown', e => {
      if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
      if (!e.repeat) this.downAt[e.code] = performance.now();
      this.keys[e.code] = true;
      if (e.code.startsWith('Arrow')) e.preventDefault();
      if (e.code === 'Space') { this.clicks++; e.preventDefault(); }
      if (e.code === 'Escape' || e.code === 'KeyP') UI.togglePause();
      if (e.code === 'KeyM') UI.toggleMute();
    });
    window.addEventListener('keyup', e => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; });
  },
  click() { const c = this.clicks > 0; this.clicks = 0; return c; }
};

// ---------------- controllers ----------------
class HumanCtrl {
  constructor(side) { this.side = side; this.kind = 'human'; }
  update(dt, g) {
    const s = this.side, p = g.pads[s], r = g.rally;
    const serving = (r.state === 'hold' || r.state === 'toss') && r.server === s;
    let tx = p.x, td = PAD_DMIN;
    const w = View.pointerToWorld(Input.nx, Input.ny);
    if (w) { tx = w.x; td = w.z * s; } else tx = p.x;
    if (Input.keys.ArrowLeft || Input.keys.KeyA) tx = p.x - 1.6 * dt * s;
    if (Input.keys.ArrowRight || Input.keys.KeyD) tx = p.x + 1.6 * dt * s;
    [tx, td] = clampPad(s, tx, td, serving);
    if (r.state === 'toss' && r.server === s && p.lockX != null) tx = p.lockX;
    const k = damp(30, dt);
    padPhysics(p, lerp(p.x, tx, k), lerp(p.z, s * td, k), dt);
    padFollowY(g, p, dt);
    if (Input.click() && g.canServe(s)) {
      const f = -s * p.vzS, lat = s * p.vxS;
      const kind = f > 1.3 ? 'fast' : f < -0.7 ? 'short' : 'normal';
      const xl = clamp(-s * p.x * 0.65 + lat * 0.08, -0.55, 0.55);
      g.requestServe(s, { kind, x2: s * xl });
    }
  }
  shot(g, ball, bv) {
    const s = this.side, p = g.pads[s];
    const f = -s * p.vzS, lat = clamp(s * p.vxS, -4, 4);
    const o = clamp(s * (ball[0] - p.x) / REACH, -1, 1);
    const h = ball[1] - TY;
    const perfect = Math.abs(bv[1]) < 0.7;
    let pw = clamp((f - 0.35) / 3.4, 0, 1.35);
    let kind = 'drive';
    if (f < -0.9) kind = 'drop';
    else if (h > 0.28 && pw > 0.65) kind = 'smash';
    if (g.boost[s] >= 1 && kind !== 'drop') kind = 'boost';
    const pm = Math.min(pw, 1), over = Math.max(0, pw - 1);
    let txl = s * ball[0] * 0.3 + o * 0.5 + lat * 0.085;
    let depth, T, top, err = (perfect ? 0.45 : 1) * (0.035 + 0.05 * pw);
    if (kind === 'drop') { depth = 0.42 + rand(-0.05, 0.05); T = 0.66; top = 0; err *= 0.5; }
    else if (kind === 'smash') { depth = 0.85 + 0.38 * pm + over * 0.6; T = 0.4; top = 7; }
    else if (kind === 'boost') { depth = 1.05; T = 0.33; top = 8; txl = clamp(txl, -0.6, 0.6); err = 0.01; }
    else { depth = 0.55 + 0.6 * pm + over * 0.7; T = lerp(0.68, 0.44, pm); top = 1.5 + 4.5 * pm; }
    if (perfect && kind !== 'drop') T *= 0.92;
    depth += gauss() * err; txl += gauss() * err;
    const edge = Math.abs(o) > 0.86;
    return { kind, perfect, edge, tx: s * clamp(txl, -1.05, 1.05), depth, T, top, ax: clamp(-lat * 0.8, -2.6, 2.6) * s, power: pw };
  }
}

// Where (and when) side s can best meet the incoming ball, near the top of its bounce.
function planIntercept(r, s, prefer) {
  const chain = predictChain(r.seg, 5);
  let bounceIdx = -1;
  for (let i = 1; i < chain.length; i++) { const c = chain[i]; if (c.ev.type === 'table' && Math.sign(c.at[2]) === s) { bounceIdx = i; break; } if (c.ev.type !== 'table') break; }
  if (bounceIdx < 0) return null; // going out or into the net: let it go
  const ps = chain[bounceIdx].seg, nxt = chain[bounceIdx + 1];
  const tEnd = nxt ? nxt.ev.t : ps.t0 + 1.2;
  const P = [0, 0, 0], V = [0, 0, 0];
  let best = null;
  for (let dt = 0.03; dt < 1.1; dt += 0.015) {
    const t = ps.t0 + dt; if (t >= tEnd - 0.02) break;
    posAt(ps, t, P); velAt(ps, t, V);
    const d = P[2] * s;
    if (d < PAD_DMIN + 0.02 || d > PAD_DMAX - 0.02 || P[1] < TY - 0.08 || P[1] > TY + 0.85) continue;
    const sc = Math.abs(V[1] + 0.25 * prefer) + 0.35 * Math.abs(d - 1.65);
    if (!best || sc < best.sc) best = { sc, x: P[0], d, t };
  }
  return best;
}

// ---- two players, one keyboard (side camera: "up" on screen is -x, screen left is +z) ----
const KEYSETS = {
  1: { up: 'KeyW', down: 'KeyS', hit: 'KeyD', drop: 'KeyA', moveLbl: 'W S', hitLbl: 'D', dropLbl: 'A' },
  '-1': { up: 'ArrowUp', down: 'ArrowDown', hit: 'ArrowLeft', drop: 'ArrowRight', moveLbl: '\u2191 \u2193', hitLbl: '\u2190', dropLbl: '\u2192' }
};
class KeyCtrl {
  constructor(side) { this.side = side; this.kind = 'human'; this.k = KEYSETS[side]; this.vx = 0; this.planFor = -1; this.plan = null; this.seen = {}; this.pressT = 0; this.pressFor = -1; this.pressAfterBounce = false; }
  pressed(code) { const t = Input.downAt[code] || 0; if (t === (this.seen[code] || 0)) return false; this.seen[code] = t; return true; }
  update(dt, g) {
    const s = this.side, p = g.pads[s], r = g.rally, K = Input.keys, k = this.k;
    const serving = (r.state === 'hold' || r.state === 'toss') && r.server === s;
    const dir = (K[k.down] ? 1 : 0) - (K[k.up] ? 1 : 0);
    const hitP = this.pressed(k.hit), dropP = this.pressed(k.drop);
    const incoming = r.state === 'live' && r.ruling && r.ruling.hitter === -s && !r.ruling.decided;
    // ball about to arrive and paddle lined up: up/down now aim the shot instead of moving away from it
    const set = incoming && this.plan && Math.abs(r.ball[2] - p.z) < 0.7 && Math.abs(this.plan.x - p.x) < REACH;
    this.vx = lerp(this.vx, dir * (set ? 0.35 : 2.2), damp(dir ? 10 : 16, dt));
    let tx = p.x + this.vx * dt, td = HL + 0.45;
    if (incoming) {
      if (this.planFor !== r.shotId) { this.planFor = r.shotId; this.plan = planIntercept(r, s, 1); this.pressFor = -1; }
      // first tap per incoming ball counts for timing: after the bounce = PERFECT window
      if (hitP && this.pressFor !== r.shotId) { this.pressFor = r.shotId; this.pressT = Input.downAt[k.hit]; this.pressAfterBounce = r.ruling.hitOK; }
      if (this.plan) {
        td = this.plan.d;
        const dx = this.plan.x - tx;
        if (Math.abs(dx) < 0.32) tx += dx * damp(4.5, dt); // gentle magnet when close
      } else td = padDepth(p);
    } else if (serving) td = HL + 0.25;
    [tx, td] = clampPad(s, tx, td, serving);
    if (r.state === 'toss' && r.server === s && p.lockX != null) tx = p.lockX;
    const cd = padDepth(p), step = 3.2 * dt; // depth moves by itself
    padPhysics(p, tx, s * (cd + clamp(td - cd, -step, step)), dt);
    padFollowY(g, p, dt);
    if ((hitP || dropP) && g.canServe(s)) {
      g.requestServe(s, { kind: dropP ? 'short' : dir ? 'fast' : 'normal', x2: dir ? dir * 0.5 : clamp(-p.x * 0.6, -0.5, 0.5) });
    }
  }
  shot(g, ball, bv) {
    const s = this.side, p = g.pads[s], K = Input.keys, k = this.k, r = g.rally;
    const age = this.pressFor === r.shotId ? (performance.now() - this.pressT) / 1000 : 99;
    const perfect = this.pressAfterBounce && age <= 0.3;
    const hard = perfect || !!K[k.hit], soft = !!K[k.drop] && !hard;
    const dir = (K[k.down] ? 1 : 0) - (K[k.up] ? 1 : 0);
    const h = ball[1] - TY;
    let kind = 'drive';
    const pw = perfect ? 1 : hard ? 0.72 : 0.38;
    if (soft) kind = 'drop';
    else if (hard && h > 0.27) kind = 'smash';
    if (g.boost[s] >= 1 && hard) kind = 'boost';
    let tx = dir ? dir * (perfect ? 0.66 : 0.52) * HW : clamp(-p.x * 0.4, -0.45, 0.45) + gauss() * 0.12;
    let depth, T, top, err = (perfect ? 0.35 : 1) * (0.03 + 0.045 * pw);
    if (kind === 'drop') { depth = 0.42 + rand(-0.04, 0.04); T = 0.66; top = 0; err *= 0.5; }
    else if (kind === 'smash') { depth = 0.9 + 0.25 * pw; T = 0.4; top = 7; }
    else if (kind === 'boost') { depth = 1.05; T = 0.33; top = 8; tx = clamp(tx, -0.55, 0.55); err = 0.01; }
    else { depth = 0.55 + 0.6 * pw; T = lerp(0.68, 0.44, pw); top = 1.5 + 4.5 * pw; }
    if (perfect && kind !== 'drop') T *= 0.92;
    depth += gauss() * err; tx += gauss() * err;
    const o = clamp(s * (ball[0] - p.x) / REACH, -1, 1);
    // aimed shots curve away from the opponent after the bounce
    return { kind, perfect, edge: Math.abs(o) > 0.9, tx: clamp(tx, -1.0, 1.0), depth, T, top, ax: dir * (kind === 'drop' ? 0.3 : 0.9), power: pw };
  }
}

class AICtrl {
  constructor(side, level, style) {
    this.side = side; this.kind = 'ai'; this.setLevel(level); this.style = style || 'all';
    this.planFor = -1; this.plan = null; this.react = 0; this.serveT = 1.2; this.wander = 0;
  }
  setLevel(L) {
    this.L = L = clamp(L, 0, 1);
    this.reaction = 0.3 - 0.2 * L; this.speed = 1.35 + 2.9 * L; this.spread = 0.35 + 0.45 * L;
    this.err = 0.15 - 0.115 * L; this.power = 0.3 + 0.62 * L; this.smash = 0.08 + 0.62 * L;
    this.blunder = 0.13 - 0.11 * L; this.perfect = 0.08 + 0.5 * L;
  }
  update(dt, g) {
    const s = this.side, p = g.pads[s], r = g.rally;
    let tx = Math.sin(g.rally.now * 0.7 + s) * 0.12, td = HL + 0.5;
    const serving = (r.state === 'hold' || r.state === 'toss') && r.server === s;
    if (r.state === 'live' && r.ruling && r.ruling.hitter === -s && !r.ruling.decided) {
      if (this.planFor !== r.shotId) { this.planFor = r.shotId; this.react = this.reaction * rand(0.75, 1.35); this.plan = this.makePlan(r); }
      if (this.react > 0) { this.react -= dt; tx = p.x; td = padDepth(p); }
      else if (this.plan) { tx = this.plan.x; td = this.plan.d; }
    } else if (serving) {
      tx = this.serveX == null ? (this.serveX = rand(-0.45, 0.45)) : this.serveX; td = HL + 0.25;
      if (g.canServe(s)) {
        this.serveT -= dt;
        if (this.serveT <= 0) {
          this.serveT = rand(0.9, 1.7);
          const kinds = this.L > 0.5 ? ['normal', 'fast', 'short', 'fast'] : ['normal', 'normal', 'short'];
          g.requestServe(s, { kind: pick(kinds), x2: s * rand(-0.5, 0.5) });
          this.serveX = null;
        }
      }
    } else if (r.state === 'live' && r.ruling && r.ruling.hitter === s) {
      tx = clamp(r.ball[0] * 0.35, -0.4, 0.4); td = HL + 0.45;
    }
    [tx, td] = clampPad(s, tx, td, serving);
    if (r.state === 'toss' && r.server === s && p.lockX != null) tx = p.lockX;
    const dx = tx - p.x, dz = s * td - p.z, dist = Math.hypot(dx, dz), step = this.speed * dt;
    const k = dist > step ? step / dist : 1;
    padPhysics(p, p.x + dx * k, p.z + dz * k, dt);
    padFollowY(g, p, dt);
  }
  makePlan(r) {
    const best = planIntercept(r, this.side, this.style === 'power' ? 0.85 : this.style === 'spin' ? 1.1 : 1.0);
    if (!best) return null;
    best.x += this.side * rand(-0.07, 0.07);
    return best;
  }
  shot(g, ball, bv) {
    const s = this.side;
    const perfect = Math.random() < this.perfect && Math.abs(bv[1]) < 1.2;
    const h = ball[1] - TY;
    let kind = 'drive';
    if (h > 0.26 && Math.random() < this.smash) kind = 'smash';
    else if (Math.random() < 0.08 + 0.08 * this.L && this.style !== 'power') kind = 'drop';
    if (g.boost[s] >= 1 && kind !== 'drop' && Math.random() < 0.6) kind = 'boost';
    const pw = clamp(this.power + gauss() * 0.15 + (this.style === 'power' ? 0.15 : 0), 0.1, 1);
    let tx = clamp(gauss() * 0.6, -1, 1) * this.spread * HW * 1.2;
    let depth = 0.6 + 0.55 * Math.random(), T = lerp(0.7, 0.45, pw), top = 1.5 + 4.5 * pw;
    if (kind === 'smash') { depth = 0.95 + rand(0, 0.25); T = 0.41; top = 7; }
    if (kind === 'drop') { depth = 0.4 + rand(0, 0.12); T = 0.66; top = 0; }
    if (kind === 'boost') { depth = 1.05; T = 0.35; top = 8; tx = clamp(tx, -0.55, 0.55); }
    const e = this.err * (perfect ? 0.4 : 1);
    tx += gauss() * e; depth += gauss() * e;
    let assist = true;
    if (Math.random() < this.blunder && kind !== 'boost') {
      const b = Math.random();
      if (b < 0.45) depth = HL + rand(0.05, 0.3);
      else if (b < 0.8) tx = Math.sign(tx || 1) * (HW + rand(0.04, 0.25));
      else { assist = false; T = 0.34; top = 12; }
    }
    const ax = (this.style === 'spin' ? rand(-2.4, 2.4) : rand(-0.8, 0.8));
    return { kind, perfect, edge: false, tx, depth, T, top, ax, power: pw, assist };
  }
}

class RemoteCtrl {
  constructor(side) { this.side = side; this.kind = 'remote'; this.t = null; }
  setTarget(m) { this.t = m; }
  update(dt, g) {
    const p = g.pads[this.side];
    if (this.t) {
      const k = damp(18, dt);
      padPhysics(p, lerp(p.x, this.t.x, k), lerp(p.z, this.t.z, k), dt);
      p.y = lerp(p.y, this.t.y, k);
    } else padPhysics(p, p.x, p.z, dt);
  }
}

// ---------------- rally: one ball in play ----------------
class Rally {
  constructor(g) { this.g = g; this.now = 0; this.state = 'idle'; this.seg = null; this.ev = null; this.ruling = null; this.ball = [0, -5, 0]; this.bv = [0, 0, 0]; this.disp = [0, -5, 0]; this.off = [0, 0, 0]; this.shotId = 0; this.server = 1; this.floorN = 0; this.boost = false; this.kind = ''; this.marker = null; this.tossSeg = null; }
  reset() { this.state = 'idle'; this.seg = null; this.ruling = null; this.ball = [0, -5, 0]; this.disp = [0, -5, 0]; this.off = [0, 0, 0]; this.marker = null; this.boost = false; }
  hold(server) { this.state = 'hold'; this.server = server; this.seg = null; this.ruling = null; this.boost = false; this.marker = null; this.off = [0, 0, 0]; }
  startToss(side, x0, z0) { this.state = 'toss'; this.server = side; this.tossSeg = mkSeg(this.now, [x0, TY + 0.14, z0], [0, 3.05, 0], [0, -G, 0]); }
  visible() { return this.state === 'hold' || this.state === 'toss' || this.state === 'live' || this.state === 'dead'; }
  applyShot(sh, remote) {
    const old = this.disp.slice();
    this.seg = mkSeg(this.now, sh.p, sh.v, sh.a, sh.top, sh.sx); this.ev = nextEvent(this.seg);
    this.ruling = { hitter: sh.side, serve: !!sh.serve, own: 0, opp: 0, hitOK: false, decided: false };
    this.state = 'live'; this.shotId++; this.floorN = 0; this.boost = sh.kind === 'boost'; this.kind = sh.kind;
    this.marker = null;
    for (const c of predictChain(this.seg, 3).slice(1)) { if (c.ev.type === 'table' && Math.sign(c.at[2]) === -sh.side) { this.marker = c.at; break; } if (c.ev.type !== 'table') break; }
    posAt(this.seg, this.now, this.ball);
    if (remote && old[1] > 0) for (let i = 0; i < 3; i++) this.off[i] = old[i] - this.ball[i]; else this.off = [0, 0, 0];
  }
  update(dt) {
    this.now += dt;
    const g = this.g;
    if (this.state === 'hold') {
      const p = g.pads[this.server];
      this.ball[0] = p.x + this.server * 0.0; this.ball[1] = TY + 0.14 + Math.sin(this.now * 3) * 0.01; this.ball[2] = this.server * Math.max(padDepth(p) - 0.04, HL + 0.08);
      this.bv = [0, 0, 0];
    } else if (this.state === 'toss') {
      posAt(this.tossSeg, this.now, this.ball); velAt(this.tossSeg, this.now, this.bv);
      if (g.isLocal(this.server) && this.bv[1] < 0 && g.pendingServe && this.ball[1] <= g.pendingServe.p[1]) g.executeServe();
      else if (this.ball[1] < TY - 0.3) { this.state = 'hold'; }
    } else if (this.state === 'live' || this.state === 'dead') {
      let guard = 0;
      while (this.ev && this.ev.t <= this.now && guard++ < 8) this.handleEvent(this.ev);
      posAt(this.seg, this.now, this.ball); velAt(this.seg, this.now, this.bv);
      if (this.ruling && this.ruling.decided && this.now - this.ruling.decidedAt > 2.5) this.state = 'idle';
    }
    const k = Math.exp(-dt / 0.07);
    for (let i = 0; i < 3; i++) { this.off[i] *= k; this.disp[i] = this.ball[i] + this.off[i]; }
  }
  handleEvent(ev) {
    const g = this.g, r = this.ruling, P = posAt(this.seg, ev.t), V = velAt(this.seg, ev.t);
    const ns = afterEvent(this.seg, ev);
    if (ev.type === 'table') {
      const side = Math.sign(P[2]) || 1;
      Sfx.table(Math.abs(V[1])); View.ringAt(P, this.boost ? 0xffb14a : BRAND.orange);
      View.burst(P, this.boost ? 26 : 6, this.boost ? 0xff7a2a : 0xffffff, this.boost ? 1.8 : 0.7, 0.4);
      if (this.boost) View.shake(0.02);
      if (r && !r.decided) {
        const h = r.hitter;
        if (r.serve) {
          if (side === h && r.own === 0 && r.opp === 0) r.own = 1;
          else if (side === -h && r.own === 1 && r.opp === 0) { r.opp = 1; r.hitOK = true; this.marker = null; }
          else if (side === -h && r.opp >= 1) { r.opp++; this.decide(h, r.serve ? 'ace' : 'winner'); }
          else this.decide(-h, 'fault');
        } else {
          if (side === -h) { r.opp++; if (r.opp === 1) { r.hitOK = true; this.marker = null; } else this.decide(h, 'winner'); }
          else this.decide(-h, 'own');
        }
      }
    } else if (ev.type === 'net') {
      Sfx.net();
      if (r && !r.decided) this.decide(-r.hitter, 'net');
    } else {
      this.floorN++;
      if (this.floorN <= 2) Sfx.floor();
      if (r && !r.decided) { if (r.opp >= 1) this.decide(r.hitter, r.serve ? 'ace' : 'winner'); else this.decide(-r.hitter, 'out'); }
      if (this.floorN >= 3) { this.seg = mkSeg(ev.t, ns.p, [0, 0, 0], [0, 0, 0]); this.ev = null; return; }
    }
    this.seg = ns; this.ev = nextEvent(ns);
  }
  decide(winner, reason) {
    const r = this.ruling; r.decided = true; r.decidedAt = this.now; this.marker = null;
    if (this.state === 'live') this.state = 'dead';
    if (this.g.isLocal(-r.hitter)) this.g.commitPoint(winner, reason, { kind: this.kind, hitter: r.hitter });
  }
  checkHit(side, p) {
    const r = this.ruling;
    if (this.state !== 'live' || !r || r.decided || r.hitter !== -side || !r.hitOK) { p.prevRel = null; return false; }
    const b = this.ball, rel = (b[2] - p.z) * side, dx = b[0] - p.x;
    let hit = false;
    if (b[1] > TY - 0.3 && b[1] < TY + 1.2 && Math.abs(dx) < REACH) {
      if (Math.abs(rel) < 0.045) hit = true;
      else if (p.prevRel != null && Math.sign(rel) !== Math.sign(p.prevRel) && Math.abs(rel - p.prevRel) < 0.9) hit = true;
    }
    p.prevRel = rel;
    return hit;
  }
}

// ---------------- match scoring ----------------
class Match {
  constructor(fmt, first) {
    this.pts = fmt.pts; this.bestOf = fmt.bestOf; this.need = Math.ceil(fmt.bestOf / 2);
    this.score = [0, 0]; this.games = [0, 0]; this.gameNo = 1; this.gameFirst = first; this.pi = 0;
    this.over = false; this.winner = 0; this.history = []; this.server = first;
  }
  serverNow() {
    const n = this.score[0] + this.score[1], dz = 2 * (this.pts - 1);
    const flips = n < dz ? Math.floor(n / 2) : (this.pts - 1) + (n - dz);
    return flips % 2 === 0 ? this.gameFirst : -this.gameFirst;
  }
  flags() {
    const [a, b] = this.score, P = this.pts;
    const f = { deuce: a >= P - 1 && b >= P - 1 && a === b, gp: 0, mp: 0 };
    if (a >= P - 1 && a > b) f.gp = 1; else if (b >= P - 1 && b > a) f.gp = -1;
    if (f.gp && this.games[idx(f.gp)] === this.need - 1) f.mp = f.gp;
    return f;
  }
  addPoint(w, reason, info) {
    const before = this.score.slice();
    this.score[idx(w)]++; this.pi++;
    let gameEnd = null;
    const [a, b] = this.score;
    if ((a >= this.pts || b >= this.pts) && Math.abs(a - b) >= 2) {
      const gw = a > b ? 1 : -1; this.games[idx(gw)]++; this.history.push([a, b]); gameEnd = { winner: gw, score: [a, b] };
      if (this.games[idx(gw)] >= this.need) { this.over = true; this.winner = gw; }
      else { this.gameNo++; this.score = [0, 0]; this.gameFirst = -this.gameFirst; }
    }
    this.server = this.serverNow();
    return this.state({ winner: w, reason, info, gameEnd, before });
  }
  state(last) {
    return { t: 'ms', pi: this.pi, score: this.score.slice(), games: this.games.slice(), gameNo: this.gameNo, server: this.server, over: this.over, winner: this.winner, history: this.history.slice(), last: last || null, flags: this.flags(), pts: this.pts, bestOf: this.bestOf };
  }
}

// ---------------- replay recorder ----------------
const Replay = {
  buf: [], playing: false, t: 0, end: 0, speed: 0.4, onDone: null,
  rec(t, g) {
    const P = s => { const p = g.pads[s]; return { x: p.x, y: p.y, z: p.z, swing: p.swing, bodyX: p.bodyX, bodyZ: p.bodyZ }; };
    this.buf.push({ t, b: g.rally.disp.slice(), v: g.rally.visible(), boost: g.rally.boost, pads: { 1: P(1), '-1': P(-1) } });
    while (this.buf.length && this.buf[0].t < t - 6) this.buf.shift();
  },
  start(from, to, done) {
    const fr = this.buf.filter(f => f.t >= from && f.t <= to);
    if (fr.length < 20) { done(); return false; }
    this.frames = fr; this.t = fr[0].t; this.end = fr[fr.length - 1].t; this.playing = true; this.onDone = done;
    return true;
  },
  frame() { const f = this.frames; let i = 0; while (i < f.length - 1 && f[i + 1].t <= this.t) i++; return f[i]; },
  update(dt) { if (!this.playing) return; this.t += dt * this.speed; if (this.t >= this.end) this.stop(); },
  stop() { if (!this.playing) return; this.playing = false; const d = this.onDone; this.onDone = null; if (d) d(); }
};

// ---------------- game flow ----------------
const OPPONENTS = [
  { name: 'NOVA', title: 'Qualifier', city: 'Abu Dhabi', lvl: 0.16, color: 0x3fa9f5, style: 'all', fmt: { pts: 7, bestOf: 1 } },
  { name: 'VECTOR', title: 'Round of 16', city: 'Al Ain', lvl: 0.36, color: 0x52d68a, style: 'all', fmt: { pts: 7, bestOf: 1 } },
  { name: 'MIRAGE', title: 'Quarter-final', city: 'Dubai', lvl: 0.54, color: 0xb36bff, style: 'spin', fmt: { pts: 11, bestOf: 1 } },
  { name: 'TITAN', title: 'Semi-final', city: 'Sharjah', lvl: 0.7, color: 0xff4d6d, style: 'power', fmt: { pts: 11, bestOf: 1 } },
  { name: 'SENTINEL', title: 'Grand Final', city: 'ADNEC, Abu Dhabi', lvl: 0.88, color: 0xff7a2a, style: 'all', fmt: { pts: 7, bestOf: 3 } }
];
const LEVELS = { rookie: { name: 'ROOKIE', lvl: 0.2, color: 0x3fa9f5 }, pro: { name: 'PRO', lvl: 0.55, color: 0x52d68a }, legend: { name: 'LEGEND', lvl: 0.88, color: 0xff7a2a } };

const Game = {
  mode: 'attract', phase: 'menu', ctrl: {}, pads: { 1: makePad(1), '-1': makePad(-1) }, rally: null, match: null,
  names: { 1: 'ETIMAD', '-1': 'IDEX' }, localSide: 1, online: false, isHost: true, boost: { 1: 0, '-1': 0 },
  timers: [], clock: 0, rallyHits: 0, versus: false, pendingServe: null, serveReadyAt: 0, stats: null, booth: null, tourStage: -1,
  ms: null, sinceReplay: 9, timeScale: 1, slowT: 0, sendT: 0, lastMs: null, fmt: { pts: 11, bestOf: 1 },
  init() { this.rally = new Rally(this); this.startAttract(); },
  after(sec, fn) { this.timers.push({ t: this.clock + sec, fn }); },
  clearTimers() { this.timers = []; },
  isLocal(side) { const c = this.ctrl[side]; return !!c && c.kind !== 'remote'; },
  canServe(side) { return this.phase === 'play' && this.rally.state === 'hold' && this.rally.server === side && this.isLocal(side) && this.rally.now >= this.serveReadyAt && !Replay.playing; },
  resetPads() { for (const s of [1, -1]) Object.assign(this.pads[s], makePad(s)); },
  newStats() { const z = () => ({ shots: 0, winners: 0, smashes: 0, perfects: 0, aces: 0, errors: 0, boosts: 0, top: 0 }); return { 1: z(), '-1': z(), longest: 0 }; },

  startAttract() {
    this.clearTimers(); Replay.stop(); this.mode = 'attract'; this.online = false; this.versus = false; this.phase = 'play';
    this.ctrl = { 1: new AICtrl(1, 0.8), '-1': new AICtrl(-1, 0.8) };
    this.names = { 1: 'ETIMAD', '-1': 'IDEX' };
    View.setAvatarColor(1, 0x3fa9f5); View.setAvatarColor(-1, BRAND.orange);
    this.match = new Match({ pts: 11, bestOf: 1 }, 1); this.stats = this.newStats(); this.boost = { 1: 0, '-1': 0 };
    this.resetPads(); this.rally.reset(); this.rally.hold(1); this.serveReadyAt = this.rally.now + 1;
    View.setCam('attract', 1, true);
    View.setJumbo({ a: 'ETIMAD', b: 'IDEX', sa: 0, sb: 0, ga: 0, gb: 0, sub: 'TABLE TENNIS TOUR' });
  },
  // opts: {mode, level, oppName, oppColor, style, fmt, localSide, online, isHost, names}
  start(opts) {
    this.clearTimers(); Replay.stop(); Replay.buf = [];
    this.mode = opts.mode; this.online = !!opts.online; this.isHost = opts.isHost !== false;
    this.localSide = opts.localSide || 1; const me = this.localSide, them = -me;
    this.versus = opts.mode === 'local';
    this.ctrl = {};
    if (this.versus) {
      this.ctrl[1] = new KeyCtrl(1); this.ctrl[-1] = new KeyCtrl(-1);
      this.names = { 1: (opts.p1 || 'PLAYER 1').toUpperCase(), '-1': (opts.p2 || 'PLAYER 2').toUpperCase() };
    } else {
      this.ctrl[me] = window.__ettt_autopilot ? new AICtrl(me, 0.85) : new HumanCtrl(me);
      this.ctrl[them] = this.online ? new RemoteCtrl(them) : new AICtrl(them, opts.level, opts.style);
      this.names = {}; this.names[me] = (opts.myName || settings.name || 'Player').toUpperCase(); this.names[them] = (opts.oppName || 'ETIMAD AI').toUpperCase();
    }
    View.setAvatarColor(me, 0x3fa9f5); View.setAvatarColor(them, opts.oppColor || BRAND.orange);
    this.fmt = opts.fmt;
    this.match = new Match(opts.fmt, opts.first || (Math.random() < 0.5 ? 1 : -1));
    this.ms = this.match.state(null);
    this.stats = this.newStats(); this.boost = { 1: 0, '-1': 0 }; this.rallyHits = 0; this.sinceReplay = 9;
    this.booth = opts.mode === 'booth' ? { score: 0, lives: 3, mult: 1, won: 0 } : null;
    this.tourStage = opts.mode === 'tour' ? opts.stage : -1;
    this.resetPads(); this.rally.reset();
    this.phase = 'intro';
    this.homeCam();
    UI.enterMatch(opts);
    this.updateBoards(this.ms);
    this.after(2.4, () => {
      UI.hideVs(); this.phase = 'play';
      Voice.say('welcome', null, true);
      if (this.rally.state === 'toss' || this.rally.state === 'live') return; // opponent already served
      this.rally.hold(this.match.server); this.serveReadyAt = this.rally.now + 0.5; Input.clicks = 0;
      UI.serveHint();
    });
  },
  homeCam() { if (this.versus) View.setCam('side', 1, true); else View.setCam('player', this.localSide, true); },
  refreshBoost() { UI.boost(this.boost[this.localSide], this.versus ? 1 : 0); if (this.versus) UI.boost(this.boost[-1], -1); },
  // ---- serving ----
  requestServe(side, o) {
    if (!this.canServe(side)) return;
    const p = this.pads[side];
    const x0 = clamp(p.x, -HW + 0.1, HW - 0.1), z0 = side * Math.max(padDepth(p) - 0.04, HL + 0.08);
    const cfg = o.kind === 'fast' ? { d2: 1.12, sp: 4.6 } : o.kind === 'short' ? { d2: 0.48, sp: 2.4 } : { d2: 0.92, sp: 3.3 };
    const x2 = clamp(o.x2, -HW + 0.12, HW - 0.12);
    const sol = solveServe(side, x0, z0, x2, cfg.d2, cfg.sp) || solveServe(side, x0, z0, 0, 0.9, 3.0);
    if (!sol) return;
    sol.kind = o.kind;
    this.pendingServe = sol; p.lockX = x0;
    if (this.ctrl[side].kind === 'human') UI.servedOnce = true;
    this.rally.startToss(side, x0, z0);
    if (this.online) Net.send({ t: 'toss', pi: this.ms.pi, x: x0, z: z0 });
    UI.hint('');
  },
  executeServe() {
    const sol = this.pendingServe; this.pendingServe = null;
    const side = this.rally.server; this.pads[side].lockX = null;
    const sh = { side, serve: true, p: [sol.p[0], this.rally.ball[1], sol.p[2]], v: sol.v, a: sol.a, top: 0, sx: 0, kind: 'serve', tags: sol.kind === 'fast' ? ['fast serve'] : [] };
    sh.p[1] = sol.p[1];
    this.onShot(sh, true);
  },
  remoteToss(m) {
    if (!this.ms || m.pi !== this.ms.pi) return;
    if (Replay.playing) Replay.stop();
    if (this.phase === 'pointEnd' || this.phase === 'intro') { this.phase = 'play'; UI.hideVs(); }
    this.rally.server = this.ms.server; this.pads[this.ms.server].lockX = m.x;
    this.rally.startToss(this.ms.server, m.x, m.z); UI.hint('');
  },
  // ---- shots ----
  doHit(side) {
    const c = this.ctrl[side], r = this.rally, ball = r.ball.slice(), bv = r.bv.slice();
    const q = c.shot(this, ball, bv);
    const speedMul = 1 + Math.min(this.rallyHits, 16) * 0.03;
    const sol = solveShot(ball, q.tx, -side * q.depth, q.T / speedMul, q.top, q.ax, q.assist !== false);
    const tags = [];
    if (q.kind === 'boost') tags.push('boost'); else if (q.kind === 'smash') tags.push('smash'); else if (q.kind === 'drop') tags.push('drop');
    if (q.perfect) tags.push('perfect'); if (q.edge) tags.push('edge');
    this.onShot({ side, serve: false, p: ball, v: sol.v, a: sol.a, top: sol.top, sx: q.ax, kind: q.kind, tags, power: q.power }, true);
  },
  onShot(sh, local) {
    const r = this.rally, side = sh.side, p = this.pads[side];
    if (local && this.online) Net.send(Object.assign({ t: 'shot', pi: this.ms.pi, pad: [p.x, p.y, p.z] }, sh));
    if (!local && sh.pad) { p.x = sh.pad[0]; p.y = sh.pad[1]; p.z = sh.pad[2]; }
    r.applyShot(sh, !local);
    this.pads[-side].prevRel = null;
    if (!sh.serve) this.rallyHits++; else this.rallyHits = 0;
    p.swingT = 0.3; p.swingDir = (sh.p[0] - p.x) * side >= 0 ? 1 : -1;
    const spd = Math.hypot(sh.v[0], sh.v[1], sh.v[2]) * 3.6 * SPEED_SCALE;
    const st = this.stats && this.stats[side];
    if (st) { st.shots++; st.top = Math.max(st.top, spd); if (sh.kind === 'smash') st.smashes++; if (sh.kind === 'boost') st.boosts++; if ((sh.tags || []).includes('perfect')) st.perfects++; }
    if (this.stats) this.stats.longest = Math.max(this.stats.longest, this.rallyHits);
    // boost meter
    const tg = sh.tags || [];
    if (sh.kind === 'boost') { this.boost[side] = 0; }
    else { if (tg.includes('perfect')) this.boost[side] = Math.min(1, this.boost[side] + 0.34); if (sh.kind === 'smash') this.boost[side] = Math.min(1, this.boost[side] + 0.15); }
    // feedback
    const strong = sh.kind === 'smash' || sh.kind === 'boost';
    Sfx.paddle(sh.serve ? 0.6 : 0.5 + (sh.power || 0.5) * 0.6, sh.kind);
    View.burst(sh.p, strong ? 30 : 8, sh.kind === 'boost' ? 0xff7a2a : 0xffe2c4, strong ? 2.2 : 0.9, 0.35);
    if (sh.kind === 'boost') { View.shake(0.05); Sfx.whoosh(); Voice.say('boost', null, true); if (this.mode !== 'attract') UI.flash(); if (!this.online && this.mode !== 'attract') this.slowT = 0.35; }
    else if (sh.kind === 'smash') View.shake(0.025);
    if (this.mode !== 'attract') {
      UI.rally(this.rallyHits); UI.speed(spd, sh.kind, tg);
      if (side === this.localSide || this.versus) {
        for (const t of tg) UI.pop(t === 'perfect' ? 'PERFECT' : t === 'boost' ? 'BOOST!!' : t === 'smash' ? 'SMASH!' : t === 'drop' ? 'DROP SHOT' : t === 'edge' ? 'EDGE' : t.toUpperCase(), t, this.versus ? side : 0);
        if (this.booth && !sh.serve) { this.booth.score += 10 * this.booth.mult + (tg.includes('perfect') ? 5 : 0) + (sh.kind === 'smash' ? 15 : 0) + (sh.kind === 'boost' ? 25 : 0); this.booth.mult = 1 + Math.floor(this.rallyHits / 6); UI.boothHud(this.booth); }
      }
      this.refreshBoost();
      if (this.boost[side] >= 1 && (side === this.localSide || this.versus) && sh.kind !== 'boost') UI.pop('BOOST READY', 'boost', this.versus ? side : 0);
    }
  },
  // ---- points ----
  commitPoint(winner, reason, info) {
    (this.ptLog = this.ptLog || []).push({ w: winner, reason, kind: info && info.kind, hitter: info && info.hitter, rally: this.rallyHits, mode: this.mode });
    if (this.mode === 'attract') { this.after(1.2, () => { this.rally.hold(this.match.server); this.serveReadyAt = this.rally.now + 0.8; }); this.match.addPoint(winner, reason, info); if (this.match.over) this.match = new Match({ pts: 11, bestOf: 1 }, 1); return; }
    if (this.phase !== 'play') return;
    if (this.online && !this.isHost) { Net.send({ t: 'pt', pi: this.ms.pi, winner, reason, info }); return; }
    this.hostPoint(winner, reason, info);
  },
  hostPoint(winner, reason, info) {
    if (!this.match || this.match.over) return;
    info = Object.assign({}, info, { rally: this.rallyHits });
    const ms = this.match.addPoint(winner, reason, info);
    if (this.online) Net.send(ms);
    this.applyMatchState(ms);
  },
  remotePoint(m) { if (this.isHost && this.ms && m.pi === this.ms.pi && this.phase === 'play') this.hostPoint(m.winner, m.reason, m.info); },
  applyMatchState(ms) {
    const prev = this.ms; this.ms = ms;
    const L = ms.last; if (!L) return;
    const r = this.rally; if (r.ruling) { r.ruling.decided = true; r.ruling.decidedAt = r.ruling.decidedAt || r.now; } if (r.state === 'live') r.state = 'dead';
    if (r.state === 'toss') r.state = 'idle';
    this.phase = 'pointEnd';
    const me = this.localSide, w = L.winner, iWon = w === me, wName = this.names[w];
    const st = this.stats;
    if (L.reason === 'ace') st[w].aces++;
    if (L.reason === 'ace' || L.reason === 'winner') st[w].winners++; else st[-w].errors++;
    // headline
    const vs = this.versus;
    let main = iWon || vs ? 'POINT' : 'POINT ' + wName, sub = '';
    const k = L.info && L.info.kind, byWinner = L.info && L.info.hitter === w;
    if (L.reason === 'ace') main = 'ACE!';
    else if (byWinner && k === 'boost') main = 'BOOST WINNER!';
    else if (byWinner && k === 'smash') main = 'SMASH WINNER!';
    sub = { net: 'Into the net', out: 'Out', fault: 'Service fault', own: 'Hit own side', winner: 'Unreturned', ace: 'Unreturnable serve' }[L.reason] || '';
    const rallyN = (L.info && L.info.rally) || 0;
    if (rallyN >= 6) sub += ` · ${rallyN}-shot rally`;
    UI.banner(iWon && !vs ? 'YOU WIN THE POINT' : wName + ' WINS THE POINT', main, sub, iWon || vs ? 'win' : 'lose', 1500);
    Sfx.cheer(iWon || vs ? 0.6 + Math.min(rallyN, 12) * 0.05 + (k === 'boost' || k === 'smash' ? 0.3 : 0) : 0.35);
    if (iWon || vs) Sfx.jingle(true); else Sfx.groan();
    View.cheer = Math.min(1.5, 0.5 + rallyN * 0.06 + (k === 'smash' || k === 'boost' ? 0.5 : 0));
    // commentary
    if (L.reason === 'ace') Voice.say('ace'); else if (byWinner && k === 'smash') Voice.say('smash'); else if (rallyN >= 8) Voice.say('rally');
    else if (L.reason === 'net') Voice.say('net'); else if (L.reason === 'out') Voice.say('out'); else Voice.say('winner');
    if (L.reason === 'ace' || (byWinner && (k === 'smash' || k === 'boost'))) View.flashJumbo(L.reason === 'ace' ? 'ACE!' : k === 'boost' ? 'BOOST!' : 'SMASH!');
    if (L.reason === 'winner' || L.reason === 'ace') this.boost[w] = Math.min(1, this.boost[w] + 0.2);
    this.refreshBoost();
    this.updateBoards(ms);
    // booth challenge scoring
    let boothOver = false;
    if (this.booth) {
      const B = this.booth;
      if (iWon) { B.score += 100 + (L.reason === 'ace' ? 50 : 0) + rallyN * 5; B.won++; this.ctrl[-me].setLevel(0.3 + B.won * 0.06); }
      else { B.lives--; }
      B.mult = 1; UI.boothHud(B);
      if (B.lives <= 0) boothOver = true;
    }
    // what's next
    let delay = 1.7;
    if (ms.over || boothOver) {
      delay = 3.0;
      if ((ms.over && (ms.winner === me || vs)) || boothOver) this.confetti(6);
      this.after(1.3, () => { UI.banner(ms.over ? 'MATCH OVER' : 'GAME OVER', (boothOver ? 'FINAL SCORE ' + this.booth.score : this.names[ms.winner] + ' WINS'), '', ms.winner === me || boothOver || vs ? 'win' : 'lose', 2400); Voice.say('match', { n: this.names[ms.winner] || '' }, true); Sfx.cheer(1.4); View.cheer = 1.5; });
    } else if (L.gameEnd) {
      delay = 3.1;
      this.after(1.4, () => { UI.banner('GAME ' + (ms.gameNo - 1), this.names[L.gameEnd.winner] + ' TAKES IT', L.gameEnd.score.join(' – '), L.gameEnd.winner === me || vs ? 'win' : 'lose', 1700); Voice.say('game', { n: this.names[L.gameEnd.winner] }, true); });
    } else {
      const f = ms.flags;
      this.after(1.5, () => {
        if (f.mp) { UI.pop('MATCH POINT', 'mp'); Voice.say('matchPoint', { n: this.names[f.mp] }, true); }
        else if (f.gp) { UI.pop('GAME POINT', 'gp'); Voice.say('gamePoint', { n: this.names[f.gp] }, true); }
        else if (f.deuce) { UI.pop('DEUCE', 'gp'); Voice.say('deuce', null, true); }
      });
    }
    const highlight = (L.reason === 'ace' || (byWinner && (k === 'smash' || k === 'boost')) || rallyN >= 8) && (this.sinceReplay >= 2 || k === 'boost');
    const next = () => {
      if (this.ms !== ms) return;
      if (ms.over || boothOver) { this.phase = 'over'; UI.results(this.resultData(ms, boothOver)); return; }
      if (this.phase === 'play' && (r.state === 'toss' || r.state === 'live')) return; // opponent already served
      this.phase = 'play'; this.rallyHits = 0; UI.rally(0); Input.clicks = 0;
      r.hold(ms.server); this.serveReadyAt = r.now + 0.35;
      UI.serveHint();
    };
    if (highlight && !ms.over && !boothOver) {
      this.sinceReplay = 0;
      const tEnd = r.now;
      this.after(1.6, () => {
        if (this.phase !== 'pointEnd' || this.ms !== ms) return;
        const ok = Replay.start(tEnd - 3.4, tEnd + 0.25, () => { UI.replay(false); this.homeCam(); if (this.ms === ms && this.phase === 'pointEnd') this.after(0.5, next); });
        if (ok) { UI.replay(true); View.setCam('replay'); } else this.after(0.1, next);
      });
    } else { this.sinceReplay++; this.after(delay, next); }
  },
  confetti(n) {
    const cols = [0xff7a2a, 0xffd27a, 0x3fa9f5, 0xffffff, 0x52d68a];
    for (let i = 0; i < n; i++) this.after(i * 0.28, () => View.burst([rand(-1.2, 1.2), TY + rand(0.6, 1.4), rand(-1.4, 1.4)], 45, pick(cols), 3.2, 1.6));
  },
  updateBoards(ms) {
    const me = this.localSide, them = -me;
    UI.score(ms, this.names, me);
    View.setJumbo({ a: this.names[1], b: this.names[-1], sa: ms.score[0], sb: ms.score[1], ga: ms.games[0], gb: ms.games[1], sub: this.mode === 'tour' ? 'WORLD TOUR · ' + OPPONENTS[this.tourStage].title.toUpperCase() : this.online ? 'ONLINE MATCH' : this.mode === 'booth' ? 'BOOTH CHALLENGE' : this.versus ? 'HEAD TO HEAD' : 'TABLE TENNIS TOUR' });
  },
  resultData(ms, boothOver) {
    return { mode: this.mode, ms, names: this.names, me: this.localSide, stats: this.stats, booth: this.booth, boothOver, stage: this.tourStage, online: this.online };
  },
  quitToMenu() { this.clearTimers(); Replay.stop(); if (this.online) Net.close(); this.online = false; this.versus = false; this.startAttract(); },
  // ---- frame ----
  update(rawDt) {
    if (UI.paused && !this.online) { View.update(0, this.viewState()); return; }
    let dt = rawDt;
    if (this.slowT > 0) { this.slowT -= rawDt; dt = rawDt * 0.3; }
    dt *= (window.__ettt_timescale || 1);
    this.clock += dt;
    for (let i = 0; i < this.timers.length; i++) { const t = this.timers[i]; if (t.t <= this.clock) { this.timers.splice(i--, 1); t.fn(); } }
    if (Replay.playing) { if (Input.click()) Replay.stop(); else Replay.update(dt); View.update(dt, this.viewState()); return; }
    const r = this.rally;
    for (const s of [1, -1]) if (this.ctrl[s]) this.ctrl[s].update(dt, this);
    r.update(dt);
    for (const s of [1, -1]) {
      if (this.isLocal(s) && (this.phase === 'play' || this.mode === 'attract') && r.checkHit(s, this.pads[s])) this.doHit(s);
    }
    if (this.mode !== 'attract') Replay.rec(r.now, this);
    if (this.online) {
      this.sendT -= rawDt;
      if (this.sendT <= 0) { this.sendT = 1 / 30; const p = this.pads[this.localSide]; Net.send({ t: 'pd', x: +p.x.toFixed(4), y: +p.y.toFixed(4), z: +p.z.toFixed(4) }); }
    }
    View.update(dt, this.viewState());
  },
  viewState() {
    const r = this.rally;
    if (Replay.playing) {
      const f = Replay.frame();
      return { ball: f.b, ballVisible: f.v, boost: f.boost, speedy: true, trail: true, marker: null, pads: { 1: f.pads[1], '-1': f.pads[-1] }, showAvatars: true };
    }
    const me = this.localSide;
    const rc = r.ruling && this.ctrl[-r.ruling.hitter];
    const showMarker = settings.markers && r.marker && this.mode !== 'attract' && rc && rc.kind === 'human' && (this.versus || r.ruling.hitter === -me);
    return { ball: r.disp, ballVisible: r.visible(), boost: r.boost, speedy: r.kind === 'smash', trail: r.state === 'live' || r.state === 'dead', marker: showMarker ? r.marker : null, pads: this.pads, showAvatars: true };
  }
};
