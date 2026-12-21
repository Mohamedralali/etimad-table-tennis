// ============================================================
//  NET: laptop-to-laptop link (WebRTC via PeerJS)
//  The host's code is the address. After the handshake the two
//  laptops talk directly; the signalling server only introduces them.
// ============================================================
const Net = {
  peer: null, conn: null, role: null, code: null, open: false, rtt: 0, handlers: {}, pingTimer: 0, cb: null, joinTimer: 0,
  ALPHA: 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789',
  makeCode() { let c = ''; for (let i = 0; i < 5; i++) c += this.ALPHA[Math.floor(Math.random() * this.ALPHA.length)]; return c; },
  peerId(code) { return 'etimad-ttt-' + code.toLowerCase(); },
  opts() {
    const q = new URLSearchParams(location.search), o = { debug: 0 };
    if (q.get('peerHost')) { o.host = q.get('peerHost'); o.port = +(q.get('peerPort') || 9000); o.secure = q.get('peerSecure') === '1'; o.path = q.get('peerPath') || '/'; }
    return o;
  },
  available() { return typeof Peer === 'function'; },
  host(cb) {
    this.close(); this.role = 'host'; this.cb = cb;
    let tries = 0;
    const open = () => {
      this.code = this.makeCode();
      const peer = this.peer = new Peer(this.peerId(this.code), this.opts());
      peer.on('open', () => cb.onCode && cb.onCode(this.code));
      peer.on('connection', c => {
        if (this.conn && this.open) { c.on('open', () => { c.send({ t: 'busy' }); setTimeout(() => c.close(), 400); }); return; }
        this.bind(c);
      });
      peer.on('error', e => {
        if (e.type === 'unavailable-id' && tries++ < 5) { peer.destroy(); open(); return; }
        cb.onError && cb.onError(this.explain(e));
      });
      peer.on('disconnected', () => { if (!peer.destroyed) setTimeout(() => { try { peer.reconnect(); } catch (x) { } }, 1000); });
    };
    open();
  },
  join(code, cb) {
    this.close(); this.role = 'guest'; this.cb = cb; this.code = code;
    const peer = this.peer = new Peer(this.opts());
    peer.on('open', () => {
      const c = peer.connect(this.peerId(code), { reliable: true, serialization: 'json' });
      this.bind(c);
    });
    peer.on('error', e => { clearTimeout(this.joinTimer); cb.onError && cb.onError(this.explain(e)); });
    clearTimeout(this.joinTimer);
    this.joinTimer = setTimeout(() => { if (!this.open) { cb.onError && cb.onError('Could not reach that match. Check the code, and that both laptops are online.'); this.close(); } }, 15000);
  },
  explain(e) {
    const t = e && e.type;
    if (t === 'peer-unavailable') return 'No match found with that code. Ask your opponent to press Create again and read you the new code.';
    if (t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed') return 'Cannot reach the match server. Check the internet connection on this laptop.';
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
    clearInterval(this.pingTimer); clearTimeout(this.joinTimer);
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
