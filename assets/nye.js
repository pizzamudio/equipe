// Soirée du 31 décembre : feux d'artifice, bulles de boissons, ruban de fête et compte à rebours jusqu'à minuit.
// S'active tout seul le 31 décembre (et jusqu'à 6 h le 1er janvier). Test : ajouter ?nye=1 à l'adresse. Coupé par « Affichage simple ».
(function () {
  var d = new Date(), m = d.getMonth() + 1, j = d.getDate(), h = d.getHours();
  var on = (m === 12 && j === 31) || (m === 1 && j === 1 && h < 6);
  if (/[?&]nye=1/.test(location.search)) on = true; if (/[?&]nye=0/.test(location.search)) on = false;
  if (!on) return;
  try { if (localStorage.getItem('simple') === '1') return; } catch (e) {}
  var off = false; try { off = localStorage.getItem('nye_off') === '1'; } catch (e) {}
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  var year = (m === 12 || /[?&]nye=1/.test(location.search)) ? d.getFullYear() + 1 : d.getFullYear();

  var css = document.createElement('style');
  css.textContent = '.ny-fx{position:fixed;inset:0;width:100%;height:100%;z-index:6;pointer-events:none}' +
    '.ny-rib{position:fixed;left:0;right:0;top:env(safe-area-inset-top,0);z-index:9;pointer-events:none;text-align:center;font:800 12px/1 Archivo,system-ui,sans-serif;letter-spacing:.06em;color:#1b1214;padding:5px 8px;background:linear-gradient(90deg,#ffd34d,#ff6fb5,#6fd3ff,#ffd34d);background-size:300% 100%;animation:nyr 6s linear infinite;box-shadow:0 2px 10px rgba(0,0,0,.4)}' +
    '@keyframes nyr{to{background-position:300% 0}}' +
    '.ny-b{position:fixed;bottom:-40px;z-index:7;pointer-events:none;font-size:26px;animation:nyb linear infinite;filter:drop-shadow(0 0 6px rgba(255,211,77,.5))}' +
    '@keyframes nyb{0%{transform:translateY(0) rotate(-12deg);opacity:0}10%{opacity:1}50%{transform:translateY(-55vh) rotate(14deg)}100%{transform:translateY(-115vh) rotate(-10deg);opacity:0}}' +
    '.ny-disco{position:fixed;inset:0;z-index:5;pointer-events:none;background:radial-gradient(circle at 12% 100%,rgba(255,80,170,.20),transparent 45%),radial-gradient(circle at 88% 100%,rgba(80,200,255,.20),transparent 45%);animation:nyd 3.2s ease-in-out infinite alternate}' +
    '@keyframes nyd{from{opacity:.55}to{opacity:1}}' +
    '.ny-cd{position:fixed;right:10px;bottom:calc(10px + env(safe-area-inset-bottom,0));z-index:7;pointer-events:none;background:rgba(20,16,18,.78);border:1px solid rgba(255,211,77,.6);border-radius:14px;padding:6px 10px;font:800 12px/1.2 Archivo,system-ui,sans-serif;color:#ffd34d;text-align:center}' +
    '.ny-cd b{display:block;font-size:17px;color:#fff;letter-spacing:.04em}' +
    '.ny-dance{display:inline-block;animation:nydn .6s ease-in-out infinite alternate}@keyframes nydn{from{transform:rotate(-14deg) translateY(0)}to{transform:rotate(14deg) translateY(-3px)}}' +
    '.ny-big{position:fixed;left:50%;top:30%;transform:translateX(-50%);z-index:120;pointer-events:none;text-align:center;font:900 38px/1.1 Archivo,system-ui,sans-serif;color:#ffd34d;text-shadow:0 0 18px rgba(255,211,77,.8),0 2px 0 #7a4b00;animation:nybg 5s ease forwards}' +
    '@keyframes nybg{0%{opacity:0;transform:translateX(-50%) scale(.4)}12%{opacity:1;transform:translateX(-50%) scale(1.1)}20%{transform:translateX(-50%) scale(1)}85%{opacity:1}100%{opacity:0}}' +
    '.ny-off{position:fixed;left:10px;bottom:calc(8px + env(safe-area-inset-bottom,0));z-index:7;font:700 11px/1 Archivo,system-ui,sans-serif;color:#cbbfc3;background:rgba(20,16,18,.7);border:1px solid rgba(255,255,255,.2);border-radius:14px;padding:6px 9px}';
  document.head.appendChild(css);

  function mk(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; document.body.appendChild(e); return e; }

  if (off) { // décoration coupée sur cet appareil : un petit bouton pour la remettre
    var bt = mk('button', 'ny-off', '🥂 Remettre la fête'); bt.style.left = '48px'; bt.onclick = function () { try { localStorage.removeItem('nye_off'); } catch (e) {} location.reload(); }; return;
  }

  mk('div', 'ny-disco');
  var rib = mk('div', 'ny-rib', '<span class="ny-dance">🪩</span> 31 DÉCEMBRE · BONNE SOIRÉE ! <span class="ny-dance">🥂</span> <span class="ny-dance">💃</span>');
  var cd = mk('div', 'ny-cd', 'Bonne année dans<b id="ny-t">--:--:--</b>');
  var off2 = mk('button', 'ny-off', '✖ Couper la fête'); off2.style.pointerEvents = 'auto'; off2.style.left = '48px';
  off2.onclick = function () { try { localStorage.setItem('nye_off', '1'); } catch (e) {} location.reload(); };

  // bulles de boissons qui montent
  if (!reduce) {
    var EM = ['🥂', '🍾', '🍹', '🍸', '🍻', '🎉', '🪩', '✨', '🎊', '🍷'];
    for (var i = 0; i < 12; i++) {
      var b = mk('div', 'ny-b', EM[i % EM.length]);
      b.style.left = (4 + Math.random() * 90) + '%'; b.style.animationDuration = (9 + Math.random() * 9) + 's'; b.style.animationDelay = (-Math.random() * 14) + 's'; b.style.fontSize = (20 + Math.random() * 16) + 'px';
    }
  }

  // feux d'artifice (canvas léger, ~30 images/s)
  var cv = mk('canvas', 'ny-fx'), ctx = cv.getContext('2d'), W = 0, H = 0, P = [], R = [], last = 0, nextBurst = 0;
  function size() { var r = window.devicePixelRatio > 1.5 ? 1.5 : 1; W = cv.width = Math.round(innerWidth * r); H = cv.height = Math.round(innerHeight * r); }
  size(); addEventListener('resize', size);
  var COL = ['#ffd34d', '#ff6fb5', '#6fd3ff', '#9dff7a', '#ffffff', '#ff8a3d', '#c28bff'];
  function burst(x, y, n) {
    var c = COL[Math.floor(Math.random() * COL.length)], c2 = COL[Math.floor(Math.random() * COL.length)];
    for (var k = 0; k < n; k++) { var a = Math.random() * 6.283, s = (0.6 + Math.random()) * (W / 420); P.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, l: 1, c: k % 3 ? c : c2 }); }
  }
  function launch() { R.push({ x: W * (0.12 + Math.random() * 0.76), y: H, ty: H * (0.15 + Math.random() * 0.35), v: H / 70 }); }
  function frame(t) {
    requestAnimationFrame(frame); if (document.hidden || t - last < 33) return; last = t;
    ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.fillRect(0, 0, W, H); ctx.globalCompositeOperation = 'lighter';
    if (!reduce && t > nextBurst) { launch(); nextBurst = t + 900 + Math.random() * 1800; }
    for (var i = R.length - 1; i >= 0; i--) { var r = R[i]; r.y -= r.v; ctx.fillStyle = '#ffe9a8'; ctx.fillRect(r.x, r.y, 2.5, 7); if (r.y <= r.ty) { burst(r.x, r.y, 46); R.splice(i, 1); } }
    for (var j = P.length - 1; j >= 0; j--) { var p = P[j]; p.x += p.vx; p.y += p.vy; p.vy += W / 9000; p.vx *= 0.985; p.l -= 0.017; if (p.l <= 0) { P.splice(j, 1); continue; } ctx.globalAlpha = p.l; ctx.fillStyle = p.c; ctx.fillRect(p.x, p.y, 3, 3); }
    ctx.globalAlpha = 1;
  }
  requestAnimationFrame(frame);
  window.nyeShow = function (txt) { var e = mk('div', 'ny-big', txt); setTimeout(function () { e.remove(); }, 5200); for (var k = 0; k < 8; k++) setTimeout(launch, k * 220); };

  // compte à rebours jusqu'à minuit ; à minuit : grand final
  var fired = false, tt = document.getElementById('ny-t');
  function tick() {
    var n = new Date(), mid = new Date(n.getFullYear(), 11, 31, 24, 0, 0); if (n.getMonth() === 0 && n.getDate() === 1) mid = new Date(n.getFullYear(), 0, 1, 0, 0, 0);
    var s = Math.round((mid - n) / 1000);
    if (s > 0) { var hh = Math.floor(s / 3600), mm = Math.floor(s % 3600 / 60), ss = s % 60; tt.textContent = (hh < 10 ? '0' : '') + hh + ':' + (mm < 10 ? '0' : '') + mm + ':' + (ss < 10 ? '0' : '') + ss; if (s <= 10) tt.style.color = '#ff6fb5'; }
    else { cd.style.display = 'none'; rib.innerHTML = '<span class="ny-dance">🎆</span> BONNE ANNÉE ' + year + ' ! <span class="ny-dance">🥂</span>'; if (!fired && s > -30) { fired = true; window.nyeShow('🎆 BONNE ANNÉE ' + year + ' ! 🥂'); } }
  }
  tick(); setInterval(tick, 1000);
})();
