// Ambiance de Noël : neige, guirlande lumineuse et bonnet sur le logo. S'active tout seul du 1er décembre au 6 janvier.
(function () {
  var d = new Date(), m = d.getMonth() + 1, j = d.getDate();
  var on = m === 12 || (m === 1 && j <= 6);
  if (/[?&]noel=1/.test(location.search)) on = true; if (/[?&]noel=0/.test(location.search)) on = false;
  if (!on) return;
  var HAT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 126 112"><defs><linearGradient id="nr" x1="0" y1="0" x2="1" y2="0.4"><stop offset="0" stop-color="#f24a4a"/><stop offset=".55" stop-color="#d3202a"/><stop offset="1" stop-color="#8f0b14"/></linearGradient><radialGradient id="nf" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".7" stop-color="#f4eee6"/><stop offset="1" stop-color="#d9cfc2"/></radialGradient><linearGradient id="ns" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient></defs><path d="M14 84 C12 42 40 14 80 14 C102 14 118 30 114 52 C112 62 108 70 112 84 Z" fill="url(#nr)"/><path d="M30 80 C28 50 44 30 66 24" fill="none" stroke="#7d0910" stroke-opacity=".35" stroke-width="4" stroke-linecap="round"/><path d="M62 82 C60 60 72 40 94 34" fill="none" stroke="#7d0910" stroke-opacity=".3" stroke-width="3.5" stroke-linecap="round"/><path d="M20 72 C22 46 42 24 70 19" fill="none" stroke="#ff9a9a" stroke-opacity=".55" stroke-width="3" stroke-linecap="round"/><rect x="8" y="80" width="106" height="12" fill="url(#ns)" opacity=".0"/><g fill="url(#nf)" stroke="#d6ccbf" stroke-width="1.2"><circle cx="10" cy="83" r="9"/><circle cx="22" cy="88" r="9"/><circle cx="36" cy="90" r="9"/><circle cx="50" cy="91" r="9"/><circle cx="64" cy="91" r="9"/><circle cx="78" cy="90" r="9"/><circle cx="92" cy="89" r="9"/><circle cx="104" cy="86" r="9"/><circle cx="112" cy="80" r="8"/><circle cx="10" cy="72" r="8"/><circle cx="104" cy="70" r="8"/><rect x="8" y="72" width="108" height="20" rx="9"/></g><path d="M14 86 C40 92 86 92 112 86" fill="none" stroke="#d9cfc2" stroke-opacity=".7" stroke-width="2"/><g class="nl-pom"><g fill="url(#nf)" stroke="#d6ccbf" stroke-width="1"><circle cx="112" cy="62" r="7"/><circle cx="120" cy="58" r="6"/><circle cx="104" cy="58" r="6"/><circle cx="116" cy="70" r="6"/><circle cx="106" cy="68" r="6"/><circle cx="112" cy="52" r="6"/><circle cx="112" cy="60" r="9"/></g></g></svg>';
  var css = document.createElement('style');
  css.textContent = '.nl-lights{position:fixed;left:0;right:0;top:env(safe-area-inset-top,0);height:14px;z-index:9;pointer-events:none;opacity:.9;' +
    'background:radial-gradient(circle at 8px 7px,#ff4d4d 3.5px,transparent 4.5px) 0 0/72px 14px,radial-gradient(circle at 26px 7px,#ffd34d 3.5px,transparent 4.5px) 0 0/72px 14px,radial-gradient(circle at 44px 7px,#4fd66a 3.5px,transparent 4.5px) 0 0/72px 14px,radial-gradient(circle at 62px 7px,#4da6ff 3.5px,transparent 4.5px) 0 0/72px 14px;animation:nlb 2.4s ease-in-out infinite alternate;filter:drop-shadow(0 0 3px rgba(255,255,255,.5))}' +
    '@keyframes nlb{from{filter:brightness(.55) drop-shadow(0 0 2px rgba(255,255,255,.3))}to{filter:brightness(1.25) drop-shadow(0 0 5px rgba(255,255,255,.7))}}' +
    '.nl-hat{position:fixed;z-index:8;pointer-events:none;transform-origin:50% 100%;animation:nls 4.6s ease-in-out infinite;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}.nl-hat svg{display:block;width:100%;height:100%}' +
    '@keyframes nls{0%{transform:rotate(-18deg) translateY(0)}35%{transform:rotate(-12deg) translateY(-1.5%)}70%{transform:rotate(-8deg) translateY(.5%)}100%{transform:rotate(-15deg) translateY(-1%)}}' +
    '.nl-pom{transform-box:view-box;transform-origin:112px 50px;animation:nlp 1.9s ease-in-out infinite alternate}@keyframes nlp{from{transform:rotate(-14deg)}to{transform:rotate(16deg)}}' +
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
      var w = r.height * 0.85, hh = w * 0.89;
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
