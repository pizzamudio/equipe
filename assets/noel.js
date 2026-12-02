// Ambiance de Noël : neige, guirlande lumineuse et bonnet sur le logo. S'active tout seul du 1er décembre au 6 janvier.
(function () {
  var d = new Date(), m = d.getMonth() + 1, j = d.getDate();
  var on = m === 12 || (m === 1 && j <= 6);
  if (/[?&]noel=1/.test(location.search)) on = true; if (/[?&]noel=0/.test(location.search)) on = false;
  if (!on) return;
  var HAT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 90"><defs><linearGradient id="nr" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#ef3b3b"/><stop offset="1" stop-color="#b3111a"/></linearGradient></defs><path d="M12 70 C14 34 40 10 72 12 C86 13 92 24 90 36 C84 30 72 30 66 40 C60 50 64 62 90 70 Z" fill="url(#nr)"/><rect x="4" y="64" width="92" height="22" rx="11" fill="#fff" stroke="#e6dccf" stroke-width="2"/><circle cx="90" cy="36" r="10" fill="#fff" stroke="#e6dccf" stroke-width="2"/></svg>';
  var css = document.createElement('style');
  css.textContent = '.nl-lights{position:fixed;left:0;right:0;top:env(safe-area-inset-top,0);height:14px;z-index:9;pointer-events:none;opacity:.9;' +
    'background:radial-gradient(circle at 8px 7px,#ff4d4d 3.5px,transparent 4.5px) 0 0/72px 14px,radial-gradient(circle at 26px 7px,#ffd34d 3.5px,transparent 4.5px) 0 0/72px 14px,radial-gradient(circle at 44px 7px,#4fd66a 3.5px,transparent 4.5px) 0 0/72px 14px,radial-gradient(circle at 62px 7px,#4da6ff 3.5px,transparent 4.5px) 0 0/72px 14px;animation:nlb 2.4s ease-in-out infinite alternate;filter:drop-shadow(0 0 3px rgba(255,255,255,.5))}' +
    '@keyframes nlb{from{filter:brightness(.55) drop-shadow(0 0 2px rgba(255,255,255,.3))}to{filter:brightness(1.25) drop-shadow(0 0 5px rgba(255,255,255,.7))}}' +
    '.nl-hat{position:fixed;z-index:8;pointer-events:none;transform-origin:50% 100%;animation:nls 3.2s ease-in-out infinite alternate;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}.nl-hat svg{display:block;width:100%;height:100%}' +
    '@keyframes nls{from{transform:rotate(-17deg)}to{transform:rotate(-8deg)}}' +
    '.nl-snow{position:fixed;inset:0;width:100%;height:100%;z-index:7;pointer-events:none}';
  document.head.appendChild(css);
  var g = document.createElement('div'); g.className = 'nl-lights'; document.body.appendChild(g);
  // bonnets : posés sur le « P » de chaque logo visible (suivent le logo quand il bouge)
  var hats = new Map();
  function sync() {
    document.querySelectorAll('img[src*="logo.svg"]').forEach(function (im) {
      if (!hats.has(im)) { var h = document.createElement('div'); h.className = 'nl-hat'; h.innerHTML = HAT; document.body.appendChild(h); hats.set(im, h); }
    });
    hats.forEach(function (h, im) {
      if (!im.isConnected) { h.remove(); hats.delete(im); return; }
      var r = im.getBoundingClientRect(), cs = getComputedStyle(im);
      if (r.width < 20 || cs.visibility === 'hidden' || cs.display === 'none' || r.bottom < 0 || r.top > innerHeight) { h.style.display = 'none'; return; }
      var w = r.height * 0.8, hh = w * 0.9;
      h.style.display = ''; h.style.opacity = cs.opacity;
      h.style.width = w + 'px'; h.style.height = hh + 'px';
      h.style.left = (r.left + r.width * 0.07 - w / 2) + 'px'; h.style.top = (r.top + r.height * 0.3 - hh) + 'px';
    });
  }
  // neige
  var cv = document.createElement('canvas'); cv.className = 'nl-snow'; document.body.appendChild(cv);
  var cx = cv.getContext('2d'), W = 0, H = 0, F = [], dpr = Math.min(2, window.devicePixelRatio || 1);
  function size() { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  size(); addEventListener('resize', size);
  var N = Math.min(70, Math.round(W / 9));
  for (var i = 0; i < N; i++) F.push({ x: Math.random() * W, y: Math.random() * H, r: 1 + Math.random() * 2.6, s: 0.4 + Math.random() * 1.1, p: Math.random() * 6.28, a: 0.35 + Math.random() * 0.5 });
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  function loop() {
    if (!document.hidden) {
      cx.clearRect(0, 0, W, H);
      if (!calm) {
        for (var i = 0; i < F.length; i++) {
          var f = F[i]; f.y += f.s; f.p += 0.015; f.x += Math.sin(f.p) * 0.4;
          if (f.y > H + 5) { f.y = -5; f.x = Math.random() * W; }
          cx.beginPath(); cx.fillStyle = 'rgba(255,255,255,' + f.a + ')'; cx.arc(f.x, f.y, f.r, 0, 6.283); cx.fill();
        }
      }
      sync();
    }
    requestAnimationFrame(loop);
  }
  loop();
})();
