// ============================================================
//  CORE: constants, helpers, storage, ball physics
// ============================================================
const VERSION = '2.0';
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const pick = arr => arr[Math.floor(Math.random() * arr.length)];
const gauss = () => { let u = 0, v = 0; while (!u) u = Math.random(); while (!v) v = Math.random(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
const idx = s => (s === 1 ? 0 : 1);
const damp = (k, dt) => 1 - Math.exp(-k * dt);

const store = {
  get(k, d) { try { const v = localStorage.getItem('ettt.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('ettt.' + k, JSON.stringify(v)); } catch (e) { } }
};
const settings = Object.assign({ name: 'Player', volume: 0.8, commentary: 'en', gfx: 'auto', shake: true, markers: true }, store.get('settings', {}));
delete settings.quality; // replaced by gfx (auto | high | fast | lite)
function saveSettings() { store.set('settings', settings); }

// ---- table geometry (metres) ----
const TY = 0.76;        // table top height
const HL = 1.37;        // half length (z)
const HW = 0.7625;      // half width (x)
const NH = 0.1525;      // net height
const NOV = 0.1525;     // net overhang past the side lines
const R = 0.022;        // ball radius (slightly larger than real, for readability)
const G = 7.2;          // game gravity: a touch floaty so rallies are playable with a mouse
const E = 0.86;         // table restitution
const EF = 0.55;        // floor restitution
const REACH = 0.21;     // how far from the paddle centre the ball can still be hit
const PAD_DMIN = HL - 0.22, PAD_DMAX = HL + 0.78, PAD_XMAX = 1.1;
const SPEED_SCALE = 3.2; // shown km/h = real m/s * 3.6 * this (arcade feel)

// ---- ball segments: closed-form flight, so every computer gets the same path ----
function mkSeg(t0, p, v, a, top, sx) {
  return { t0, p: [p[0], p[1], p[2]], v: [v[0], v[1], v[2]], a: [a[0], a[1], 0], top: top || 0, sx: sx || 0 };
}
function posAt(s, t, o) {
  const d = t - s.t0; o = o || [0, 0, 0];
  o[0] = s.p[0] + s.v[0] * d + 0.5 * s.a[0] * d * d;
  o[1] = s.p[1] + s.v[1] * d + 0.5 * s.a[1] * d * d;
  o[2] = s.p[2] + s.v[2] * d;
  return o;
}
function velAt(s, t, o) {
  const d = t - s.t0; o = o || [0, 0, 0];
  o[0] = s.v[0] + s.a[0] * d; o[1] = s.v[1] + s.a[1] * d; o[2] = s.v[2];
  return o;
}
// later (descending) root of p + v t + 0.5 a t^2 = h, a < 0
function descRoot(a, v, p, h) {
  if (a >= 0) return null;
  const c = p - h, D = v * v - 2 * a * c;
  if (D < 0) return null;
  const sq = Math.sqrt(D);
  const t1 = (-v - sq) / a, t2 = (-v + sq) / a;
  const t = Math.max(t1, t2);
  return t > 1e-5 ? t : null;
}
const _tmp = [0, 0, 0];
function nextEvent(s) {
  let best = null;
  if (Math.abs(s.v[2]) > 1e-6) {
    const tn = -s.p[2] / s.v[2];
    if (tn > 1e-5) {
      const P = posAt(s, s.t0 + tn, _tmp);
      if (Math.abs(P[0]) <= HW + NOV && P[1] - R < TY + NH && P[1] > TY - 0.02) best = { type: 'net', t: s.t0 + tn };
    }
  }
  const tt = descRoot(s.a[1], s.v[1], s.p[1], TY + R);
  if (tt != null) {
    const P = posAt(s, s.t0 + tt, _tmp);
    if (Math.abs(P[0]) <= HW + R * 0.3 && Math.abs(P[2]) <= HL + R * 0.3 && (!best || s.t0 + tt < best.t)) best = { type: 'table', t: s.t0 + tt };
  }
  if (!best) {
    const tf = descRoot(s.a[1], s.v[1], s.p[1], R);
    if (tf != null) best = { type: 'floor', t: s.t0 + tf };
  }
  return best;
}
// the segment that follows an event
function afterEvent(s, ev) {
  const P = posAt(s, ev.t), V = velAt(s, ev.t);
  if (ev.type === 'table') {
    P[1] = TY + R;
    const v = [V[0] + s.sx * 0.03, -E * V[1] * (1 - 0.025 * s.top), V[2] * (1 + 0.012 * s.top)];
    return mkSeg(ev.t, P, v, [s.sx * 0.35, -(G + s.top * 0.45), 0], s.top * 0.6, s.sx * 0.4);
  }
  if (ev.type === 'net') {
    const dir = Math.sign(V[2]) || 1;
    P[2] = -dir * (R + 0.004);
    return mkSeg(ev.t, P, [V[0] * 0.3, Math.min(V[1], 0) * 0.3, -V[2] * 0.12], [0, -G, 0], 0, 0);
  }
  // floor
  P[1] = R;
  return mkSeg(ev.t, P, [V[0] * 0.7, -EF * V[1], V[2] * 0.7], [0, -G, 0], 0, 0);
}
// chain of segments a ball will follow (used by the AI and the landing marker)
function predictChain(seg, maxEvents) {
  const out = [{ seg, ev: null }];
  let s = seg;
  for (let i = 0; i < (maxEvents || 5); i++) {
    const ev = nextEvent(s);
    if (!ev) break;
    const ns = afterEvent(s, ev);
    out.push({ seg: ns, ev, at: posAt(s, ev.t) });
    if (ev.type !== 'table') break;
    s = ns;
  }
  return out;
}

// ---- shot solver: land on (tx, tz) after T seconds, with topspin dip and side curve ----
function solveShot(p0, tx, tz, T, top, ax, assist) {
  const ty = TY + R;
  let tt = T, tp = top, last = null;
  for (let i = 0; i < 16; i++) {
    const ay = -(G + tp);
    const v = [(tx - p0[0] - 0.5 * ax * tt * tt) / tt, (ty - p0[1] - 0.5 * ay * tt * tt) / tt, (tz - p0[2]) / tt];
    last = { v, a: [ax, ay, 0], top: tp, T: tt };
    const tn = -p0[2] / v[2];
    let ok = true;
    if (tn > 0 && tn < tt) {
      const yn = p0[1] + v[1] * tn + 0.5 * ay * tn * tn;
      if (yn < TY + NH + R + 0.03) ok = false;
    }
    if (ok || assist === false) return last;
    tt += 0.05; tp *= 0.85;
  }
  return last;
}

// ---- serve solver: bounce once on the server's side, then land on (x2, -side*d2) ----
function solveServe(side, x0, z0, x2, d2, speed) {
  const s = side, ty = TY + R;
  let best = null;
  for (let sp = speed; sp >= 1.6 && !best; sp -= 0.4) {
    for (let k = 0; k <= 18; k++) {
      const d1 = 0.3 + k * 0.05;
      const p1z = s * d1, p2z = -s * d2, vz = -s * sp;
      const T1 = (p1z - z0) / vz, T2 = (p2z - p1z) / vz;
      if (T1 <= 0.05 || T2 <= 0.1) continue;
      const vx = (x2 - x0) / (T1 + T2);
      const v1y = 0.5 * G * T2, vyIn = -v1y / E;
      const v0y = vyIn + G * T1;
      const y0 = ty - v0y * T1 + 0.5 * G * T1 * T1;
      const tn = -p1z / vz, yn = ty + v1y * tn - 0.5 * G * tn * tn;
      if (yn < TY + NH + R + 0.025) continue;
      const h = y0 - TY;
      if (h < 0.16 || h > 0.52) continue;
      const p1x = x0 + vx * T1;
      if (Math.abs(p1x) > HW - 0.04) continue;
      const score = Math.abs(h - 0.3);
      if (!best || score < best.score) best = { score, p: [x0, y0, z0], v: [vx, v0y, vz], a: [0, -G, 0], top: 0, sx: 0 };
    }
  }
  return best;
}
