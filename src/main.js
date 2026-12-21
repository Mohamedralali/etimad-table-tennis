// ============================================================
//  MAIN
// ============================================================
function boot() {
  if (typeof THREE === 'undefined') { document.body.innerHTML = '<p style="padding:40px;font:18px sans-serif;color:#fff">This browser could not start the 3D engine.</p>'; return; }
  const canvas = $('#gl');
  try { View.init(canvas); } catch (e) {
    document.body.innerHTML = '<p style="padding:40px;font:18px sans-serif;color:#fff">3D graphics (WebGL) are turned off or unavailable on this computer. Try Chrome or Edge with hardware acceleration on.</p>'; return;
  }
  Input.init(canvas);
  Game.init();
  UI.init();
  if (document.fonts && document.fonts.load) Promise.all([document.fonts.load("700 40px 'Rajdhani'"), document.fonts.load("600 40px 'Rajdhani'")]).then(() => View.refreshTextures()).catch(() => { });
  window.addEventListener('pointerdown', () => Sfx.init(), { once: true });
  window.addEventListener('keydown', () => Sfx.init(), { once: true });
  let last = performance.now();
  const frame = now => {
    const dt = Math.min(0.06, Math.max(0, (now - last) / 1000)); last = now;
    try { Game.update(dt); } catch (e) { console.error(e); }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  window.__ettt = { Game, UI, Net, View, settings, Replay };
}
boot();
