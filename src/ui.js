// ============================================================
//  UI: menus, HUD, online lobby, results, leaderboard
// ============================================================
const UI = {
  paused: false, lvl: 'pro', len: '11x1', onLen: '11x1', locLen: '7x1', lastOpts: null, rematch: { me: false, them: false }, guestName: '', hostName: '', popN: 0,
  init() {
    $$('[data-go]').forEach(b => b.addEventListener('click', () => { Sfx.init(); Sfx.ui(); this.go(b.dataset.go); }));
    // quick match
    $$('#lvlCards .opt').forEach(b => b.addEventListener('click', () => { this.lvl = b.dataset.lvl; this.press('#lvlCards .opt', b); Sfx.ui(); }));
    $$('#lenChips .chip').forEach(b => b.addEventListener('click', () => { this.len = b.dataset.len; this.press('#lenChips .chip', b); Sfx.ui(); }));
    $('#btnQuickGo').addEventListener('click', () => {
      const L = LEVELS[this.lvl], [pts, bo] = this.len.split('x').map(Number);
      this.play({ mode: 'quick', level: L.lvl, oppName: 'Etimad AI · ' + L.name, oppColor: L.color, fmt: { pts, bestOf: bo } });
    });
    // two players, one laptop
    $$('#locLen .chip').forEach(b => b.addEventListener('click', () => { this.locLen = b.dataset.len; this.press('#locLen .chip', b); Sfx.ui(); }));
    $('#btnLocalGo').addEventListener('click', () => {
      const typed = sel => ($(sel).value || '').trim().toUpperCase().slice(0, 12);
      store.set('local', { p1: typed('#lp1'), p2: typed('#lp2') });
      const p1 = typed('#lp1') || 'PLAYER 1', p2 = typed('#lp2') || 'PLAYER 2';
      const [pts, bo] = this.locLen.split('x').map(Number);
      this.play({ mode: 'local', p1, p2, oppColor: BRAND.orange, fmt: { pts, bestOf: bo } });
    });
    // tour
    $('#btnTourReset').addEventListener('click', () => { store.set('tour', 0); this.renderTour(); });
    // booth
    $('#btnBoothGo').addEventListener('click', () => {
      const n = ($('#boothName').value || '').trim().toUpperCase().slice(0, 12) || 'GUEST';
      this.boothName = n;
      this.play({ mode: 'booth', level: 0.3, oppName: 'SENTINEL', oppColor: BRAND.orange, fmt: { pts: 999, bestOf: 1 }, myName: n });
    });
    // settings
    const sn = $('#setName'); sn.value = settings.name;
    sn.addEventListener('input', () => { settings.name = sn.value.trim().slice(0, 12) || 'Player'; saveSettings(); });
    const sv = $('#setVol'); sv.value = settings.volume;
    sv.addEventListener('input', () => { settings.volume = +sv.value; saveSettings(); Sfx.init(); Sfx.setVolume(settings.volume); });
    this.chipSetting('#setCom', 'commentary', v => v, v => { if (v !== 'off') { Sfx.init(); Voice.say('welcome', null, true); } });
    const gfxNames = { high: 'High', fast: 'Fast', lite: 'Lite' };
    const gfxNote = () => { $('#setNote').textContent = 'Running: ' + gfxNames[View.gfx] + ' graphics' + (View.softGPU ? (View.gfx === 'lite' ? ' (no graphics card found on this computer)' : '. No graphics card found: Lite is recommended') : '') + '.'; };
    gfxNote();
    this.chipSetting('#setQ', 'gfx', v => v, () => { $('#setNote').textContent = 'Reload the page (F5) to apply the graphics setting.'; });
    this.chipSetting('#setShake', 'shake', v => v === '1', null);
    this.chipSetting('#setMark', 'markers', v => v === '1', null);
    // online
    $('#onName').value = settings.name;
    $('#onName').addEventListener('input', () => { settings.name = $('#onName').value.trim().slice(0, 12) || 'Player'; saveSettings(); $('#setName').value = settings.name; });
    $('#btnHost').addEventListener('click', () => this.hostMatch());
    $('#btnJoin').addEventListener('click', () => this.joinMatch());
    $('#joinCode').addEventListener('keydown', e => { if (e.key === 'Enter') this.joinMatch(); });
    $('#joinCode').addEventListener('input', e => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''); });
    $('#btnCopy').addEventListener('click', () => this.copyInvite());
    $$('#onLen .chip').forEach(b => b.addEventListener('click', () => { this.onLen = b.dataset.len; this.press('#onLen .chip', b); }));
    $('#btnStartOnline').addEventListener('click', () => this.startOnline());
    $('#btnOnlineBack').addEventListener('click', () => { Net.close(); this.resetLobby(); this.go('title'); });
    // pause
    $('#pauseBtn').addEventListener('click', () => this.togglePause());
    $('#btnResume').addEventListener('click', () => this.togglePause(false));
    $('#btnRestart').addEventListener('click', () => { this.paused = false; this.play(this.lastOpts); });
    $('#btnQuit').addEventListener('click', () => { this.paused = false; this.toMenu(); });
    $('#msgBtn').addEventListener('click', () => this.toMenu());
    this.initNet();
    this.renderBoards();
    // idle booth display: after 45 s on the title screen, hide the menu and show an AI exhibition
    this.idle = 0;
    const wake = () => { this.idle = 0; if (document.body.classList.contains('show')) this.showcase(false); };
    ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart'].forEach(ev => window.addEventListener(ev, wake, { passive: true }));
    setInterval(() => {
      const onTitle = $('#scrTitle').classList.contains('on') && Game.mode === 'attract';
      this.idle = onTitle ? this.idle + 1 : 0;
      if (this.idle >= 45 && !document.body.classList.contains('show')) this.showcase(true);
    }, 1000);
    // invite links: #join=CODE
    const m = location.hash.match(/join=([A-Z0-9]{5})/i);
    if (m) { this.go('online'); $('#joinCode').value = m[1].toUpperCase(); setTimeout(() => this.joinMatch(), 300); history.replaceState(null, '', location.pathname + location.search); }
  },
  showcase(on) {
    document.body.classList.toggle('show', on); $('#showcase').classList.toggle('on', on);
    View.showcase = on;
  },
  press(sel, el) { $$(sel).forEach(b => b.setAttribute('aria-pressed', b === el)); },
  chipSetting(sel, key, conv, after) {
    const bs = $$(sel + ' .chip');
    const sync = () => bs.forEach(b => b.setAttribute('aria-pressed', conv(b.dataset.v) === settings[key]));
    bs.forEach(b => b.addEventListener('click', () => { settings[key] = conv(b.dataset.v); saveSettings(); sync(); Sfx.ui(); if (after) after(settings[key]); }));
    sync();
  },
  show(id) { $$('.screen').forEach(s => s.classList.toggle('on', s.id === id)); },
  go(name) {
    const map = { title: 'scrTitle', quick: 'scrQuick', local: 'scrLocal', online: 'scrOnline', tour: 'scrTour', booth: 'scrBooth', settings: 'scrSettings', howto: 'scrHow' };
    if (name === 'tour') this.renderTour();
    if (name === 'title' || name === 'booth') this.renderBoards();
    if (name === 'booth') $('#boothName').value = this.boothName || (settings.name !== 'Player' ? settings.name : '');
    if (name === 'online') { $('#onName').value = settings.name; }
    if (name === 'local') { const L = store.get('local', {}); $('#lp1').value = L.p1 || (settings.name !== 'Player' ? settings.name.toUpperCase() : ''); $('#lp2').value = L.p2 || ''; }
    this.show(map[name] || 'scrTitle');
  },
  toMenu() { this.paused = false; $('#hud').hidden = true; document.body.classList.remove('versus'); Game.quitToMenu(); this.resetLobby(); this.go('title'); },
  play(opts) {
    Sfx.init(); this.lastOpts = opts; this.paused = false;
    Game.start(Object.assign({ localSide: 1 }, opts));
  },
  // ---------- match HUD ----------
  enterMatch(opts) {
    this.show(null); $('#hud').hidden = false; this.paused = false;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); // keys must reach the game, not a menu button
    const vs = opts.mode === 'local'; document.body.classList.toggle('versus', vs);
    $('#boothBox').hidden = opts.mode !== 'booth'; $('#rallyBox').hidden = opts.mode === 'booth';
    $('#netBox').hidden = !opts.online; $('#banner').classList.remove('on'); $('#pops').innerHTML = $('#popsL').innerHTML = $('#popsR').innerHTML = '';
    this.speed(null); this.rally(0); this.boost(0, vs ? 1 : 0); if (vs) this.boost(0, -1);
    if (Game.booth) this.boothHud(Game.booth);
    const me = Game.localSide;
    const av = (n, c, sub) => `<div class="av" style="--c:#${c.toString(16).padStart(6, '0')}">${n.slice(0, 1)}</div><b>${this.esc(n)}</b><span>${this.esc(sub)}</span>`;
    const oppSub = vs ? 'Player 2 · \u2191 \u2193 \u2190 \u2192' : opts.mode === 'tour' ? OPPONENTS[opts.stage].title + ' · ' + OPPONENTS[opts.stage].city : opts.online ? 'Online opponent' : opts.mode === 'booth' ? 'Booth boss' : 'Etimad AI';
    $('#vsL').innerHTML = av(Game.names[me], 0x3fa9f5, vs ? 'Player 1 · W S D A' : opts.online ? 'You' : 'Challenger');
    $('#vsR').innerHTML = av(Game.names[-me], opts.oppColor || BRAND.orange, oppSub);
    $('#vs').classList.add('on');
    this.hint('');
  },
  hideVs() { $('#vs').classList.remove('on'); },
  esc(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); },
  score(ms, names, me) {
    const rows = [[$('#sbA'), me], [$('#sbB'), -me]];
    const sa = ms.score[idx(me)], sb = ms.score[idx(-me)];
    for (const [el, s] of rows) {
      const pts = ms.score[idx(s)];
      el.querySelector('.nm').innerHTML = this.esc(names[s]) + (Game.versus ? '<small>P' + (s === 1 ? 1 : 2) + '</small>' : s === me ? '<small>YOU</small>' : '');
      el.querySelector('.gm').textContent = ms.games[idx(s)];
      el.querySelector('.pt').textContent = pts;
      el.classList.toggle('serving', ms.server === s && !ms.over);
      el.classList.toggle('lead', s === me ? sa > sb : sb > sa);
      el.querySelector('.gm').hidden = ms.bestOf === 1;
    }
    $('#sbMeta').textContent = Game.mode === 'booth' ? 'Booth challenge · 3 lives' : `Game ${ms.gameNo} · first to ${ms.pts}${ms.bestOf > 1 ? ' · best of ' + ms.bestOf : ''}`;
  },
  rally(n) { $('#rallyN').textContent = n; $('#rallyBox').classList.toggle('on', n >= 2); },
  speed(kmh, kind) {
    $('#speedN').textContent = kmh == null ? '–' : Math.round(kmh);
    $('#speedTag').textContent = kind === 'boost' ? 'BOOST' : kind === 'smash' ? 'SMASH' : kind === 'serve' ? 'SERVE' : kind === 'drop' ? 'DROP' : '';
  },
  pop(text, cls, side) {
    const box = $(side === 1 ? '#popsL' : side === -1 ? '#popsR' : '#pops'); if (box.children.length > 2) box.firstChild.remove();
    const d = document.createElement('div'); d.className = 'pop ' + (cls || ''); d.textContent = text; box.appendChild(d);
    setTimeout(() => d.remove(), 1150);
  },
  boost(v, side) {
    const n = side === -1 ? '2' : '', ready = v >= 1;
    $('#boostFill' + n).style.width = Math.round(clamp(v, 0, 1) * 100) + '%';
    $('#boostBox' + n).classList.toggle('ready', ready);
    $('#boostLbl' + n).textContent = side ? (side === 1 ? 'P1 ' : 'P2 ') + (ready ? 'BOOST READY' : 'BOOST') : ready ? 'BOOST READY · NEXT HIT' : 'BOOST';
  },
  flash() { const f = $('#flash'); f.classList.add('on'); requestAnimationFrame(() => requestAnimationFrame(() => f.classList.remove('on'))); },
  boothHud(B) {
    $('#boothScore').textContent = B.score;
    $('#boothLives').textContent = '♥'.repeat(Math.max(0, B.lives)) + '♡'.repeat(Math.max(0, 3 - B.lives));
    $('#boothMult').textContent = B.mult > 1 ? '×' + B.mult : '';
  },
  banner(top, main, sub, cls, ms) {
    const b = $('#banner');
    b.querySelector('.t').textContent = top; b.querySelector('.m').textContent = main; b.querySelector('.s').textContent = sub || '';
    b.className = 'on ' + (cls || ''); clearTimeout(this._bt);
    this._bt = setTimeout(() => b.classList.remove('on'), ms || 1500);
  },
  hint(t) { const h = $('#hint'); if (t) h.textContent = t; h.classList.toggle('on', !!t); },
  serveHint() {
    const s = Game.rally.server, me = Game.localSide, c = Game.ctrl[s];
    if (Game.versus && c && c.k) { this.hint(Game.names[s] + ' serves · press ' + c.k.hitLbl + ' (' + c.k.dropLbl + ' for a short serve)'); return; }
    if (s === me && Game.ctrl[me] && Game.ctrl[me].kind === 'human') this.hint(this.servedOnce ? 'Your serve · click' : 'Your serve · click or press Space · flick up for a fast serve');
    else this.hint(Game.names[s] + ' to serve');
  },
  replay(on) { $('#replayTag').classList.toggle('on', on); $('#letterbox').classList.toggle('on', on); },
  togglePause(force) {
    if ($('#hud').hidden || Game.mode === 'attract') return;
    if (Game.phase === 'over') return;
    const want = force == null ? !this.paused : force;
    this.paused = want;
    if (want) {
      $('#pauseKicker').textContent = Game.online ? 'Online match' : 'Paused';
      $('#pauseTitle').textContent = Game.online ? 'Match still running' : 'Take a breath';
      $('#pauseLead').textContent = Game.online ? 'Online matches do not pause. Your opponent keeps playing.' : '';
      $('#btnRestart').hidden = Game.online;
      $('#btnQuit').textContent = Game.online ? 'Leave match' : 'Quit to menu';
      this.show('scrPause');
    } else this.show(null);
  },
  toggleMute() { this._vol = this._vol || settings.volume || 0.8; const muted = settings.volume > 0; settings.volume = muted ? 0 : this._vol; Sfx.setVolume(settings.volume); saveSettings(); $('#setVol').value = settings.volume; },
  message(title, text) { $('#msgTitle').textContent = title; $('#msgText').textContent = text; $('#hud').hidden = true; this.show('scrMsg'); },
  // ---------- results ----------
  results(d) {
    this.hint(''); $('#hud').hidden = true;
    const me = d.me, them = -me, ms = d.ms;
    const versus = d.mode === 'local';
    const won = d.mode === 'booth' ? null : versus ? true : ms.winner === me;
    const top = $('#resTop'), body = $('#resBody'), btns = $('#resBtns');
    $('#resStatus').textContent = '';
    btns.innerHTML = '';
    const b = (txt, cls, fn) => { const x = document.createElement('button'); x.className = 'btn center ' + cls; x.textContent = txt; x.style.flex = '1'; x.addEventListener('click', () => { Sfx.ui(); fn(x); }); btns.appendChild(x); return x; };
    const S = d.stats;
    const statRows = [['Points won by winners', 'winners'], ['Smashes', 'smashes'], ['Perfect hits', 'perfects'], ['Aces', 'aces'], ['Errors', 'errors'], ['Boost shots', 'boosts'], ['Top speed (km/h)', 'top']];
    const tbl = `<table class="st"><tr><th></th><th>${this.esc(d.names[me])}</th><th>${this.esc(d.names[them])}</th></tr>` +
      statRows.map(([l, k]) => { const a = Math.round(S[me][k]), c = Math.round(S[them][k]); const hiA = k === 'errors' ? a < c : a > c, hiB = k === 'errors' ? c < a : c > a; return `<tr><td>${l}</td><td class="${hiA ? 'hi' : ''}">${a}</td><td class="${hiB ? 'hi' : ''}">${c}</td></tr>`; }).join('') +
      `<tr><td>Longest rally</td><td colspan="2">${S.longest} shots</td></tr></table>`;
    if (d.mode === 'booth') {
      const B = d.booth;
      const rank = this.addScore(this.boothName || d.names[me], B.score);
      View.setCam('attract', 1, true);
      top.className = 'resTop win';
      top.innerHTML = `<div class="kicker">Booth challenge</div><h2>${B.score} PTS</h2><div class="resScore">${rank > 0 ? 'Rank #' + rank + ' on this computer' : 'Not in the top 10 this time'}</div>`;
      body.innerHTML = `<div class="card" style="margin-bottom:12px"><h3>Top 10</h3><ol class="lb">${this.lbHtml(rank)}</ol></div>`;
      b('Play again', 'primary', () => this.play(this.lastOpts));
      b('Menu', 'ghost', () => this.toMenu());
    } else {
      const games = ms.history.map(h => me === 1 ? h[0] + '–' + h[1] : h[1] + '–' + h[0]).join('  ·  ');
      let title = versus ? d.names[ms.winner] + ' WINS' : won ? 'YOU WIN' : 'YOU LOSE', kicker = versus ? '2 players · one laptop' : d.online ? 'Online match' : d.mode === 'tour' ? 'World tour · ' + OPPONENTS[d.stage].title : 'Quick match';
      if (versus) Game.confetti(6);
      let extra = '';
      View.setCam('attract', 1, true);
      if (d.mode === 'tour' && won) {
        const cleared = Math.max(store.get('tour', 0), d.stage + 1); store.set('tour', cleared);
        if (d.stage === OPPONENTS.length - 1) { title = 'CHAMPION'; extra = '<div class="trophy">🏆</div>'; View.setCam('trophy', 1, true); Game.confetti(10); }
      }
      top.className = 'resTop' + (won ? ' win' : '');
      top.innerHTML = `${extra}<div class="kicker">${this.esc(kicker)}</div><h2>${this.esc(title)}</h2><div class="resScore">${this.esc(games)}</div>`;
      body.innerHTML = tbl;
      if (d.online) {
        this.rematch = { me: false, them: false };
        b('Rematch', 'primary', x => { this.rematch.me = true; x.disabled = true; Net.send({ t: 'rematch' }); this.checkRematch(); });
        b('Leave', 'ghost', () => this.toMenu());
      } else if (d.mode === 'tour') {
        if (won && d.stage < OPPONENTS.length - 1) b('Next rival: ' + OPPONENTS[d.stage + 1].name, 'primary', () => this.playStage(d.stage + 1));
        else if (!won) b('Try again', 'primary', () => this.playStage(d.stage));
        b('Tour', '', () => { this.toMenu(); this.go('tour'); });
        b('Menu', 'ghost', () => this.toMenu());
      } else {
        b('Rematch', 'primary', () => this.play(this.lastOpts));
        b('Menu', 'ghost', () => this.toMenu());
      }
    }
    this.show('scrResults');
  },
  // ---------- leaderboard ----------
  lb() { return store.get('lb', []); },
  addScore(name, score) {
    const lb = this.lb(); const e = { name, score, t: Date.now() };
    lb.push(e); lb.sort((a, b) => b.score - a.score); const top = lb.slice(0, 10); store.set('lb', top);
    return top.indexOf(e) + 1;
  },
  lbHtml(hi, n) {
    const lb = this.lb().slice(0, n || 10);
    if (!lb.length) return '<li class="empty">No scores yet. Be the first!</li>';
    return lb.map((e, i) => `<li class="${i + 1 === hi ? 'me' : ''}"><span>${this.esc(e.name)}</span><b>${e.score}</b></li>`).join('');
  },
  renderBoards() { $('#lbTitle').innerHTML = this.lbHtml(0, 5); $('#lbBooth').innerHTML = this.lbHtml(0, 10); },
  // ---------- tour ----------
  renderTour() {
    const cleared = store.get('tour', 0);
    $('#tourList').innerHTML = OPPONENTS.map((o, i) => {
      const st = i < cleared ? 'BEATEN' : i === cleared ? 'NEXT' : 'LOCKED';
      return `<button class="stage ${i < cleared ? 'done' : ''}" data-st="${i}" ${i > cleared ? 'disabled' : ''} style="--c:#${o.color.toString(16).padStart(6, '0')}"><div class="av">${i + 1}</div><div><b>${o.name}</b><span>${o.title} · ${o.city} · ${o.fmt.bestOf > 1 ? 'best of ' + o.fmt.bestOf + ', to ' + o.fmt.pts : 'first to ' + o.fmt.pts}</span></div><em>${st}</em></button>`;
    }).join('');
    $$('#tourList .stage').forEach(b => b.addEventListener('click', () => this.playStage(+b.dataset.st)));
  },
  playStage(i) { const o = OPPONENTS[i]; this.play({ mode: 'tour', stage: i, level: o.lvl, style: o.style, oppName: o.name, oppColor: o.color, fmt: o.fmt }); },
  // ---------- online lobby ----------
  resetLobby() {
    $('#hostCode').textContent = 'Press Create to get a code'; $('#hostCode').className = 'code wait';
    $('#btnCopy').disabled = true; $('#btnHost').disabled = false; $('#btnJoin').disabled = false;
    $('#hostStatus').textContent = ''; $('#joinStatus').textContent = ''; $('#hostReady').hidden = true;
  },
  status(sel, html, cls) { const e = $(sel); e.innerHTML = html; e.className = 'status ' + (cls || ''); },
  myName() { return (settings.name || 'Player').toUpperCase().slice(0, 12); },
  hostMatch() {
    Sfx.init();
    if (!Net.available()) { this.status('#hostStatus', 'Online play is unavailable in this browser.', 'err'); return; }
    this.resetLobby(); $('#btnHost').disabled = true; $('#btnJoin').disabled = true;
    $('#hostCode').innerHTML = '<span class="dot"></span>Getting a code…';
    Net.host({
      onCode: code => {
        $('#hostCode').textContent = code; $('#hostCode').className = 'code'; $('#btnCopy').disabled = false;
        this.status('#hostStatus', '<span class="dot"></span>Waiting for your opponent to join with this code…');
      },
      onOpen: () => { this.status('#hostStatus', 'Opponent connecting…'); Net.send({ t: 'hello', name: this.myName(), v: VERSION }); },
      onError: msg => { this.status('#hostStatus', msg, 'err'); $('#btnHost').disabled = false; $('#btnJoin').disabled = false; $('#hostCode').textContent = 'Press Create to get a code'; $('#hostCode').className = 'code wait'; },
      onClose: () => this.lostConnection()
    });
  },
  joinMatch() {
    Sfx.init();
    const code = ($('#joinCode').value || '').toUpperCase().trim();
    if (!/^[A-Z0-9]{5}$/.test(code)) { this.status('#joinStatus', 'Codes have 5 letters or numbers.', 'err'); return; }
    if (!Net.available()) { this.status('#joinStatus', 'Online play is unavailable in this browser.', 'err'); return; }
    $('#btnJoin').disabled = true; $('#btnHost').disabled = true; $('#hostStatus').textContent = '';
    this.status('#joinStatus', '<span class="dot"></span>Connecting to ' + code + '…');
    Net.join(code, {
      onOpen: () => { Net.send({ t: 'hello', name: this.myName(), v: VERSION }); this.status('#joinStatus', 'Connected. Waiting for the host to start…', 'ok'); },
      onError: msg => { this.status('#joinStatus', msg, 'err'); $('#btnJoin').disabled = false; $('#btnHost').disabled = false; },
      onClose: () => this.lostConnection()
    });
  },
  copyInvite() {
    const code = Net.code, link = Net.inviteLink(code);
    const text = `Play table tennis against me! Open the Etimad Table Tennis Tour, choose Play online, then Join with code ${code}` + (link ? `\n${link}` : '');
    const done = () => { $('#btnCopy').textContent = 'Copied'; setTimeout(() => $('#btnCopy').textContent = 'Copy invite', 1500); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(done, () => this.status('#hostStatus', 'Tell your opponent the code: ' + code));
    else this.status('#hostStatus', 'Tell your opponent the code: ' + code);
  },
  startOnline() {
    const [pts, bo] = this.onLen.split('x').map(Number);
    const fmt = { pts, bestOf: bo }, first = Math.random() < 0.5 ? 1 : -1;
    this.onlineFmt = fmt;
    Net.send({ t: 'start', fmt, first, host: this.myName(), guest: this.guestName });
    this.play({ mode: 'online', online: true, isHost: true, localSide: 1, fmt, first, myName: this.myName(), oppName: this.guestName, oppColor: BRAND.orange });
  },
  checkRematch() {
    const opp = Game.names[-Game.localSide];
    if (this.rematch.me && this.rematch.them) {
      $('#resStatus').textContent = 'Starting rematch…';
      if (Game.isHost) setTimeout(() => this.startOnline(), 400);
    } else if (this.rematch.me) $('#resStatus').textContent = 'Waiting for ' + opp + '…';
    else if (this.rematch.them) $('#resStatus').textContent = opp + ' wants a rematch!';
  },
  lostConnection() {
    if (Game.online && Game.mode === 'online') { Game.quitToMenu(); this.message('Connection lost', 'Your opponent left or their connection dropped.'); }
    else { this.status('#hostStatus', 'Your opponent disconnected.', 'err'); this.status('#joinStatus', 'Disconnected from the host.', 'err'); $('#btnHost').disabled = false; $('#btnJoin').disabled = false; $('#hostReady').hidden = true; }
  },
  initNet() {
    Net.handlers = {
      hello: m => {
        if (Net.role === 'host') {
          this.guestName = String(m.name || 'GUEST').toUpperCase().slice(0, 12);
          this.status('#hostStatus', `<b>${this.esc(this.guestName)}</b> joined. Pick a length and start.`, 'ok');
          $('#hostReady').hidden = false; Sfx.jingle(true);
          if (m.v !== VERSION) this.status('#hostStatus', `${this.esc(this.guestName)} joined, but has a different game version (${this.esc(m.v)}). Send them this file.`, 'err');
        } else this.hostName = String(m.name || 'HOST').toUpperCase().slice(0, 12);
      },
      start: m => {
        if (Net.role !== 'guest') return;
        this.play({ mode: 'online', online: true, isHost: false, localSide: -1, fmt: m.fmt, first: m.first, myName: this.myName(), oppName: m.host || this.hostName, oppColor: BRAND.orange });
      },
      ms: m => { if (Net.role === 'guest' && Game.online && Game.ms && m.pi > Game.ms.pi) Game.applyMatchState(m); },
      pt: m => { if (Net.role === 'host' && Game.online) Game.remotePoint(m); },
      shot: m => {
        if (!Game.online || !Game.ms || m.pi !== Game.ms.pi || m.side === Game.localSide) return;
        if (Replay.playing) Replay.stop();
        if (Game.phase === 'pointEnd' && m.serve) Game.phase = 'play';
        Game.onShot(m, false);
      },
      toss: m => { if (Game.online) Game.remoteToss(m); },
      pd: m => { const c = Game.ctrl[-Game.localSide]; if (Game.online && c && c.kind === 'remote') c.setTarget(m); },
      rematch: () => { this.rematch.them = true; this.checkRematch(); },
      bye: () => { if (Game.online && Game.mode === 'online') { Net.close(); Game.quitToMenu(); this.message('Opponent left', 'The other player left the match.'); } else { Net.close(); this.resetLobby(); this.status('#joinStatus', 'The host closed the match.', 'err'); } },
      busy: () => { this.status('#joinStatus', 'That match already has two players.', 'err'); Net.close(); $('#btnJoin').disabled = false; $('#btnHost').disabled = false; }
    };
    setInterval(() => { if (Game.online && Net.open) $('#netBox').innerHTML = `<i style="background:${Net.rtt < 80 ? 'var(--good)' : Net.rtt < 160 ? 'var(--ac)' : 'var(--bad)'}"></i>Online · ${Math.round(Net.rtt)} ms`; }, 1000);
  }
};
