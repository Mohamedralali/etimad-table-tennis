// ============================================================
//  NET: laptop-to-laptop link (WebRTC via PeerJS)
//  The host's code is the address. After the handshake the two
//  laptops talk directly; the signalling server only introduces them.
// ============================================================
const Net = {
  peer: null, conn: null, role: null, code: null, open: false, rtt: 0, handlers: {}, pingTimer: 0, cb: null, joinTimer: 0, openTimer: 0,
  ALPHA: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  makeCode() { let c = ''; for (let i = 0; i < 5; i++) c += this.ALPHA[Math.floor(Math.random() * this.ALPHA.length)]; return c; },
  peerId(code) { return 'etimad-ttt-' + code.toLowerCase(); },
  opts() {
    const q = new URLSearchParams(location.search), o = { debug: 0 };
    if (q.get('peerHost')) { o.host = q.get('peerHost'); o.port = +(q.get('peerPort') || 9000); o.secure = q.get('peerSecure') === '1'; o.path = q.get('peerPath') || '/'; }
    return o;
  },
  available() { return typeof Peer === 'function'; },
  BLOCKED: 'Can\u2019t reach the online server from this network. Citrix and company networks usually block it. Online play works on normal internet: home Wi-Fi, a phone hotspot or the booth Wi-Fi. Everything else in the game works here.',
  NOLINK: 'Found the match, but the two laptops could not link up. A company network or Citrix may be blocking it. Put both laptops on the same phone hotspot or home Wi-Fi and try again.',
  // give up cleanly: stop retrying in the background and tell the screen why
  fail(msg) { const cb = this.cb; this.close(); if (cb && cb.onError) cb.onError(msg); },
  host(cb) {
    this.close(); this.role = 'host'; this.cb = cb;
    let tries = 0;
    const open = () => {
      this.code = this.makeCode();
      const peer = this.peer = new Peer(this.peerId(this.code), this.opts());
      let opened = false;
      peer.on('open', () => { opened = true; clearTimeout(this.openTimer); if (this.peer === peer && cb.onCode) cb.onCode(this.code); });
      peer.on('connection', c => {
        if (this.conn && this.open) { c.on('open', () => { c.send({ t: 'busy' }); setTimeout(() => c.close(), 400); }); return; }
        this.bind(c);
      });
      peer.on('error', e => {
        if (this.peer !== peer || this.open) return; // mid-match the server is no longer needed
        if (e.type === 'unavailable-id' && !opened && tries++ < 5) { peer.destroy(); open(); return; }
        // once the code is showing, only losing the server ends the wait (a guest's failed attempt doesn't)
        if (opened && !/^(network|server-error|socket-error|socket-closed)$/.test(e.type)) return;
        this.fail(this.explain(e));
      });
      peer.on('disconnected', () => { if (this.peer === peer && opened && !peer.destroyed) setTimeout(() => { try { if (this.peer === peer && !peer.destroyed) peer.reconnect(); } catch (x) { } }, 1000); });
    };
    open();
    // a network that silently swallows the connection never answers: don't wait forever
    clearTimeout(this.openTimer);
    this.openTimer = setTimeout(() => { if (this.cb === cb && !(this.peer && this.peer.open)) this.fail(this.BLOCKED); }, 12000);
  },
  join(code, cb) {
    this.close(); this.role = 'guest'; this.cb = cb; this.code = code;
    const peer = this.peer = new Peer(this.opts());
    peer.on('open', () => {
      const c = peer.connect(this.peerId(code), { reliable: true, serialization: 'json' });
      this.bind(c);
    });
    peer.on('error', e => { if (this.peer !== peer || this.open) return; this.fail(this.explain(e)); });
    clearTimeout(this.joinTimer);
    this.joinTimer = setTimeout(() => { if (this.cb === cb && !this.open) this.fail(peer.open ? this.NOLINK : this.BLOCKED); }, 15000);
  },
  explain(e) {
    const t = e && e.type;
    if (t === 'peer-unavailable') return 'No match found with that code. Ask your opponent to press Create again and read you the new code.';
    if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return this.BLOCKED;
    if (t === 'webrtc' || t === 'negotiation-failed' || t === 'disconnected') return this.NOLINK;
    if (t === 'browser-incompatible') return 'This browser cannot do online play. Use Chrome or Edge.';
    return 'Connection problem' + (t ? ' (' + t + ')' : '') + '. Try again.';
  },
  bind(c) {
    this.conn = c;
    c.on('open', () => {
      this.open = true; clearTimeout(this.joinTimer);
      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => this.send({ t: 'ping', ts: performance.now() }), 1000);
      this.cb && this.cb.onOpen && this.cb.onOpen();
    });
    c.on('data', d => this.onData(d));
    c.on('close', () => { const was = this.open; this.open = false; clearInterval(this.pingTimer); if (was && this.cb && this.cb.onClose) this.cb.onClose(); });
    c.on('error', () => { });
  },
  send(m) { if (this.conn && this.open) { try { this.conn.send(m); } catch (e) { } } },
  onData(d) {
    if (!d || !d.t) return;
    if (d.t === 'ping') { this.send({ t: 'pong', ts: d.ts }); return; }
    if (d.t === 'pong') { this.rtt = lerp(this.rtt || (performance.now() - d.ts), performance.now() - d.ts, 0.3); return; }
    const h = this.handlers[d.t]; if (h) h(d);
  },
  close() {
    clearInterval(this.pingTimer); clearTimeout(this.joinTimer); clearTimeout(this.openTimer);
    const c = this.conn, p = this.peer;
    this.cb = null; this.conn = null; this.peer = null; this.open = false; this.rtt = 0;
    try { if (c && c.open) c.send({ t: 'bye' }); } catch (e) { }
    setTimeout(() => { try { c && c.close(); } catch (e) { } try { p && p.destroy(); } catch (e) { } }, 150);
  },
  inviteLink(code) {
    if (!/^https?:/.test(location.protocol)) return '';
    return location.origin + location.pathname + location.search + '#join=' + code;
  }
};
