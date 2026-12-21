// ============================================================
//  AUDIO: every sound is synthesised, so the file works offline
// ============================================================
const Sfx = {
  ctx: null, master: null, noise: null, crowd: null, crowdLvl: 0.035,
  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = this.ctx = new AC();
    this.master = ctx.createGain();
    this.master.gain.value = settings.volume;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) { // pinkish noise
      const w = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + w * 0.099; b1 = 0.963 * b1 + w * 0.2965; b2 = 0.57 * b2 + w * 1.0526;
      d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2;
    }
    this.noise = buf;
    this.startCrowd();
  },
  setVolume(v) { if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05); },
  _noise(t, dur, type, freq, q, vol, attack) {
    const ctx = this.ctx, n = ctx.createBufferSource();
    n.buffer = this.noise; n.loop = true;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + (attack || 0.002));
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    n.connect(f).connect(g).connect(this.master);
    n.start(t, Math.random() * 1.5); n.stop(t + dur + 0.05);
    return { f, g };
  },
  _tone(t, freq, dur, vol, type, endFreq) {
    const ctx = this.ctx, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    if (endFreq) o.frequency.exponentialRampToValueAtTime(endFreq, t + dur);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.master);
    o.start(t); o.stop(t + dur + 0.05);
  },
  ok() { return this.ctx && this.ctx.state === 'running'; },
  paddle(power, kind) {
    if (!this.ok()) return; const t = this.ctx.currentTime, p = clamp(power, 0.2, 1.4);
    this._tone(t, 820 + p * 260, 0.07, 0.32 * p, 'sine', 420);
    this._tone(t, 260, 0.05, 0.18 * p, 'triangle', 140);
    this._noise(t, 0.035, 'bandpass', 2600, 1.2, 0.5 * p);
    if (kind === 'smash' || kind === 'boost') {
      this._noise(t, 0.35, 'lowpass', 900, 0.7, 0.35, 0.01);
      this._tone(t, 120, 0.25, 0.25, 'sine', 50);
    }
  },
  table(v) {
    if (!this.ok()) return; const t = this.ctx.currentTime, k = clamp(v / 5, 0.25, 1);
    this._tone(t, 1650, 0.045, 0.26 * k, 'sine', 1100);
    this._noise(t, 0.03, 'bandpass', 4200, 1.5, 0.32 * k);
  },
  net() { if (!this.ok()) return; const t = this.ctx.currentTime; this._noise(t, 0.12, 'lowpass', 500, 0.8, 0.35); this._tone(t, 180, 0.1, 0.12, 'sine', 90); },
  floor() { if (!this.ok()) return; const t = this.ctx.currentTime; this._tone(t, 900, 0.05, 0.1, 'sine', 600); this._noise(t, 0.03, 'bandpass', 2500, 1, 0.12); },
  ui() { if (!this.ok()) return; const t = this.ctx.currentTime; this._tone(t, 1250, 0.06, 0.12, 'sine', 1600); },
  whoosh() { if (!this.ok()) return; const t = this.ctx.currentTime; const n = this._noise(t, 0.45, 'bandpass', 400, 1.4, 0.25, 0.08); n.f.frequency.exponentialRampToValueAtTime(3200, t + 0.4); },
  jingle(win) {
    if (!this.ok()) return; const t = this.ctx.currentTime;
    const notes = win ? [523, 659, 784, 1047] : [392, 330];
    notes.forEach((f, i) => this._tone(t + i * 0.09, f, 0.22, 0.12, 'triangle'));
  },
  startCrowd() {
    const ctx = this.ctx, n = ctx.createBufferSource();
    n.buffer = this.noise; n.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 520; f.Q.value = 0.6;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400;
    const g = ctx.createGain(); g.gain.value = this.crowdLvl;
    n.connect(f).connect(lp).connect(g).connect(this.master); n.start();
    this.crowd = g;
  },
  cheer(intensity) {
    if (!this.ok()) return; const t = this.ctx.currentTime, k = clamp(intensity, 0.2, 1.5);
    const n = this._noise(t, 1.8 + k, 'bandpass', 750, 0.5, 0.16 * k, 0.18);
    n.f.frequency.linearRampToValueAtTime(1100, t + 0.6);
    const claps = Math.floor(18 + 30 * k);
    for (let i = 0; i < claps; i++) this._noise(t + 0.1 + Math.random() * (1.4 + k), 0.03, 'highpass', 1400 + Math.random() * 1600, 0.8, 0.05 + Math.random() * 0.05);
  },
  groan() { if (!this.ok()) return; const t = this.ctx.currentTime; const n = this._noise(t, 1.1, 'bandpass', 420, 1.2, 0.1, 0.12); n.f.frequency.linearRampToValueAtTime(260, t + 1); }
};

// ============================================================
//  COMMENTATOR: English or Arabic voice, with on-screen captions
// ============================================================
const LINES = {
  en: {
    welcome: ['Welcome to the Etimad Table Tennis Tour.', 'Welcome to the IDEX edition of the Etimad Table Tennis Tour!'],
    ace: ['Ace! Nobody touched that serve.', 'Ace! Untouchable.'],
    smash: ['What a smash!', 'Smashed! No chance.', 'Big hit, and it is a winner!'],
    boost: ['Boost shot! Unstoppable!', 'Full boost! What power!'],
    rally: ['What a rally!', 'Incredible rally, the crowd loves it!'],
    net: ['Into the net.', 'Caught the net.'],
    out: ['Just long.', 'Out!', 'Wide of the table.'],
    winner: ['Winner!', 'Clean winner.', 'Point!'],
    deuce: ['Deuce!', 'Deuce. Two clear points needed.'],
    gamePoint: ['Game point, {n}.'],
    matchPoint: ['Match point, {n}!'],
    game: ['{n} takes the game!'],
    match: ['{n} wins the match!', 'Game, set and match, {n}!'],
    comeback: ['What a comeback!']
  },
  ar: {
    welcome: ['مرحباً بكم في جولة اعتماد لكرة الطاولة.', 'أهلاً بكم في نسخة آيدكس من جولة اعتماد لكرة الطاولة!'],
    ace: ['إرسال ساحق! لم يلمسه أحد.', 'إرسال مباشر لا يُرد!'],
    smash: ['ضربة ساحقة رائعة!', 'سحق! لا فرصة للرد.'],
    boost: ['ضربة معززة! لا يمكن إيقافها!', 'قوة كاملة! يا لها من ضربة!'],
    rally: ['يا له من تبادل رائع!', 'تبادل مذهل، الجمهور سعيد!'],
    net: ['في الشبكة.', 'لمست الشبكة.'],
    out: ['خارج الطاولة.', 'طويلة قليلاً.'],
    winner: ['نقطة رابحة!', 'ضربة نظيفة!'],
    deuce: ['تعادل!', 'تعادل، يلزم الفوز بفارق نقطتين.'],
    gamePoint: ['نقطة الشوط لـ {n}.'],
    matchPoint: ['نقطة المباراة لـ {n}!'],
    game: ['{n} يفوز بالشوط!'],
    match: ['{n} يفوز بالمباراة!'],
    comeback: ['يا لها من عودة!']
  }
};
const Voice = {
  last: 0, timer: 0,
  voiceFor(lang) {
    if (!('speechSynthesis' in window)) return null;
    const vs = speechSynthesis.getVoices();
    if (lang === 'ar') return vs.find(v => /^ar/i.test(v.lang)) || null;
    return vs.find(v => /en-GB/i.test(v.lang) && /natural|online|google|neural/i.test(v.name)) || vs.find(v => /^en/i.test(v.lang) && /natural|online|google|neural/i.test(v.name)) || vs.find(v => /en-GB/i.test(v.lang)) || vs.find(v => /^en/i.test(v.lang)) || null;
  },
  say(key, vars, priority) {
    const lang = settings.commentary;
    if (lang === 'off' || !LINES[lang] || !LINES[lang][key]) return;
    const now = performance.now();
    if (!priority && now - this.last < 1600) return;
    this.last = now;
    let text = pick(LINES[lang][key]);
    if (vars) for (const k in vars) text = text.split('{' + k + '}').join(vars[k]);
    const cap = $('#caption');
    if (cap) {
      cap.textContent = text; cap.dir = lang === 'ar' ? 'rtl' : 'ltr';
      cap.classList.add('on'); clearTimeout(this.timer);
      this.timer = setTimeout(() => cap.classList.remove('on'), 2600);
    }
    if (!('speechSynthesis' in window)) return;
    const v = this.voiceFor(lang);
    if (lang === 'ar' && !v) return; // captions only if this PC has no Arabic voice
    try {
      if (priority) speechSynthesis.cancel(); else if (speechSynthesis.speaking) return;
      const u = new SpeechSynthesisUtterance(text);
      if (v) { u.voice = v; u.lang = v.lang; } else u.lang = lang === 'ar' ? 'ar-AE' : 'en-GB';
      u.rate = lang === 'ar' ? 1.0 : 1.08; u.pitch = 1.0; u.volume = clamp(settings.volume, 0, 1);
      speechSynthesis.speak(u);
    } catch (e) { }
  }
};
if ('speechSynthesis' in window) { try { speechSynthesis.getVoices(); speechSynthesis.onvoiceschanged = () => speechSynthesis.getVoices(); } catch (e) { } }
