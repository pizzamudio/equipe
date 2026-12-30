// Ambiance de Noël : neige, guirlande lumineuse et bonnet sur le logo. S'active tout seul du 1er décembre au 6 janvier.
(function () {
  var d = new Date(), m = d.getMonth() + 1, j = d.getDate();
  var on = false; // coupé à la demande d'Emmanuel (30/12/2026) ; avant : m === 12 || (m === 1 && j <= 6). Pour le test : ajouter ?noel=1 à l'adresse.
  if (/[?&]noel=1/.test(location.search)) on = true; if (/[?&]noel=0/.test(location.search)) on = false;
  try { if (localStorage.getItem('simple') === '1') return; } catch (e) {} // affichage simple : aucune déco
  var off = false; try { off = localStorage.getItem('nl_off') === '1'; } catch (e) {}
  if (on && off) { // décoration coupée sur cet appareil : seul un petit bouton permet de la remettre
    var bt = document.createElement('button'); bt.textContent = '🎄 Remettre la déco'; bt.style.cssText = 'position:fixed;left:10px;bottom:calc(8px + env(safe-area-inset-bottom,0));z-index:7;font:700 11px/1 Archivo,system-ui,sans-serif;color:#ffd9b8;background:rgba(20,16,18,.72);border:1px solid rgba(255,255,255,.12);padding:7px 11px;border-radius:99px';
    bt.onclick = function () { try { localStorage.removeItem('nl_off'); } catch (e) {} location.reload(); }; document.body.appendChild(bt); return;
  }
  if (!on) return;
  var HAT = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 126 112"><defs><linearGradient id="nr" x1="0" y1="0" x2="1" y2="0.4"><stop offset="0" stop-color="#f24a4a"/><stop offset=".55" stop-color="#d3202a"/><stop offset="1" stop-color="#8f0b14"/></linearGradient><radialGradient id="nf" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#fff"/><stop offset=".7" stop-color="#f4eee6"/><stop offset="1" stop-color="#d9cfc2"/></radialGradient><linearGradient id="ns" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".35"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient></defs><path d="M14 84 C12 42 40 14 80 14 C102 14 118 30 114 52 C112 62 108 70 112 84 Z" fill="url(#nr)"/><path d="M30 80 C28 50 44 30 66 24" fill="none" stroke="#7d0910" stroke-opacity=".35" stroke-width="4" stroke-linecap="round"/><path d="M62 82 C60 60 72 40 94 34" fill="none" stroke="#7d0910" stroke-opacity=".3" stroke-width="3.5" stroke-linecap="round"/><path d="M20 72 C22 46 42 24 70 19" fill="none" stroke="#ff9a9a" stroke-opacity=".55" stroke-width="3" stroke-linecap="round"/><rect x="8" y="80" width="106" height="12" fill="url(#ns)" opacity=".0"/><g fill="url(#nf)" stroke="#d6ccbf" stroke-width="1.2"><circle cx="10" cy="83" r="9"/><circle cx="22" cy="88" r="9"/><circle cx="36" cy="90" r="9"/><circle cx="50" cy="91" r="9"/><circle cx="64" cy="91" r="9"/><circle cx="78" cy="90" r="9"/><circle cx="92" cy="89" r="9"/><circle cx="104" cy="86" r="9"/><circle cx="112" cy="80" r="8"/><circle cx="10" cy="72" r="8"/><circle cx="104" cy="70" r="8"/><rect x="8" y="72" width="108" height="20" rx="9"/></g><path d="M14 86 C40 92 86 92 112 86" fill="none" stroke="#d9cfc2" stroke-opacity=".7" stroke-width="2"/><g class="nl-pom"><g fill="url(#nf)" stroke="#d6ccbf" stroke-width="1"><circle cx="112" cy="62" r="7"/><circle cx="120" cy="58" r="6"/><circle cx="104" cy="58" r="6"/><circle cx="116" cy="70" r="6"/><circle cx="106" cy="68" r="6"/><circle cx="112" cy="52" r="6"/><circle cx="112" cy="60" r="9"/></g></g></svg>';
  var css = document.createElement('style');
  css.textContent = '.nl-hat{position:fixed;z-index:8;pointer-events:none;transform-origin:50% 100%;animation:nls 4.6s ease-in-out infinite;filter:drop-shadow(0 2px 3px rgba(0,0,0,.45))}.nl-hat svg{display:block;width:100%;height:100%}' +
    '@keyframes nls{0%{transform:rotate(-18deg) translateY(0)}35%{transform:rotate(-12deg) translateY(-1.5%)}70%{transform:rotate(-8deg) translateY(.5%)}100%{transform:rotate(-15deg) translateY(-1%)}}' +
    '.nl-pom{transform-box:view-box;transform-origin:112px 50px;animation:nlp 1.9s ease-in-out infinite alternate}@keyframes nlp{from{transform:rotate(-14deg)}to{transform:rotate(16deg)}}' +
    '.nl-snow{position:fixed;inset:0;width:100%;height:100%;z-index:7;pointer-events:none}';

  css.textContent += '.nl-gl{position:fixed;left:0;top:env(safe-area-inset-top,0);z-index:9;pointer-events:none;overflow:visible}' +
    '.nl-b{transform-box:fill-box;transform-origin:50% 0;animation:nlg 1.6s ease-in-out infinite}@keyframes nlg{0%,100%{opacity:.5}50%{opacity:1}}' +
    '.nl-ball{transform-box:view-box;animation:nlsw 3.6s ease-in-out infinite alternate}@keyframes nlsw{from{transform:rotate(-6deg)}to{transform:rotate(6deg)}}' +
    '.nl-cd{position:fixed;left:10px;bottom:calc(10px + env(safe-area-inset-bottom,0));z-index:7;width:28px;height:28px;display:flex;align-items:center;justify-content:center;font-size:13px;opacity:.4;background:rgba(20,16,18,.6);border:1px solid rgba(255,255,255,.1);border-radius:50%;cursor:pointer}' +
    '.nl-modal{position:fixed;inset:0;z-index:95;background:rgba(10,8,9,.82);display:flex;align-items:center;justify-content:center;padding:24px;overflow:hidden}.nl-card{background:#1b1719;border:1px solid rgba(255,255,255,.14);border-radius:22px;padding:26px 22px;text-align:center;max-width:340px;position:relative;z-index:2}.nl-card h2{margin:6px 0 10px;color:#ffd34d}.nl-card p{margin:0 0 18px;color:#e9ddd0;line-height:1.45}' +
    '.nl-conf{position:absolute;top:-12px;width:8px;height:12px;border-radius:2px;animation:nlc linear infinite}@keyframes nlc{to{transform:translateY(110vh) rotate(720deg)}}' +
    '.nl-tree{display:flex;flex-direction:column;align-items:center;margin:2px auto 10px}.nl-tree svg{overflow:visible}' +
    '.nl-o{transform-box:fill-box;transform-origin:center;transform:scale(0)}.nl-o.on{transform:scale(1)}.nl-o.new{animation:nlpop .7s cubic-bezier(.2,1.7,.4,1) both;animation-delay:calc(var(--k) * .16s)}@keyframes nlpop{from{transform:scale(0)}to{transform:scale(1)}}' +
    '.nl-star{transform-box:fill-box;transform-origin:center}.full .nl-star{animation:nlst 1.6s ease-in-out infinite alternate;filter:drop-shadow(0 0 7px #ffd34d)}@keyframes nlst{from{transform:scale(1) rotate(-6deg)}to{transform:scale(1.18) rotate(6deg)}}' +
    '.nl-tl{animation:nlg 1s ease-in-out infinite}.nl-lid{transform-box:fill-box;transform-origin:left bottom}.full .nl-lid{animation:nllid 1.2s cubic-bezier(.2,1.4,.4,1) forwards}@keyframes nllid{to{transform:translate(8px,-16px) rotate(24deg)}}' +
    '.nl-wish{margin-top:2px;font-weight:800;color:#ffd34d;text-shadow:0 0 12px rgba(255,211,77,.6);animation:nlg 1.8s ease-in-out infinite}' +
    '.nl-fly{position:fixed;left:0;top:0;z-index:30;cursor:pointer;will-change:transform;filter:drop-shadow(0 0 10px rgba(255,200,80,.55))}.nl-fly.top{z-index:120}.nl-fly svg{display:block}.nl-sl{animation:nlbob .5s ease-in-out infinite alternate}@keyframes nlbob{from{transform:translateY(0)}to{transform:translateY(-3px)}}' +
    '.nl-leg{animation:nlgal .35s ease-in-out infinite alternate;transform-box:fill-box;transform-origin:50% 0}@keyframes nlgal{from{transform:rotate(-9deg)}to{transform:rotate(9deg)}}.nl-nose{animation:nlg .7s ease-in-out infinite;filter:drop-shadow(0 0 5px #ff2d2d)}' +
    '.nl-spk{position:fixed;z-index:29;width:5px;height:5px;border-radius:50%;pointer-events:none;box-shadow:0 0 6px #ffd34d;animation:nlsp 1.1s ease-out forwards}@keyframes nlsp{to{opacity:0;transform:translate(-30px,18px) scale(.2)}}.nl-spk.big{z-index:121;width:8px;height:8px;animation:nlbig 1.1s ease-out forwards}@keyframes nlbig{to{opacity:0;transform:translate(var(--dx),var(--dy)) scale(.3)}}' +
    '.nl-toast{position:fixed;left:50%;top:22%;transform:translateX(-50%);z-index:122;max-width:84vw;background:#1b1719;color:#fff;font-weight:700;border:2px solid #ffd34d;border-radius:18px;padding:16px 18px;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.6);animation:nlin .5s cubic-bezier(.2,1.6,.4,1)}.nl-toast.out{opacity:0;transition:opacity .5s}@keyframes nlin{from{transform:translateX(-50%) scale(.4);opacity:0}}' +
    '.nl-fp{position:fixed;left:0;right:0;bottom:0;z-index:6;pointer-events:none;display:flex;justify-content:center;align-items:flex-end}.nl-fpw{position:relative;width:280px;height:149px;margin-bottom:-2px}.nl-glow{position:absolute;left:0;right:0;bottom:0;height:70%;background:radial-gradient(ellipse at 50% 100%,rgba(255,120,30,.38),transparent 62%);animation:nlgl 2.2s ease-in-out infinite alternate}@keyframes nlgl{from{opacity:.6}to{opacity:1}}' +
    '.nl-ff{transform-box:fill-box;transform-origin:50% 100%;animation:nlfl .5s ease-in-out infinite alternate}@keyframes nlfl{from{transform:scale(1,.94) skewX(-2deg)}to{transform:scale(1.05,1.06) skewX(2deg)}}.nl-glow2{animation:nlgl 1.3s ease-in-out infinite alternate}' +
    '.nl-sk{animation:nlsw 3s ease-in-out infinite alternate}.nl-sp circle{animation:nlspk 1.8s ease-out infinite;transform-box:fill-box}.nl-sp circle:nth-child(2){animation-delay:.5s}.nl-sp circle:nth-child(3){animation-delay:1s}.nl-sp circle:nth-child(4){animation-delay:1.4s}@keyframes nlspk{from{opacity:1;transform:translate(0,0)}to{opacity:0;transform:translate(8px,-46px) scale(.3)}}';
  document.head.appendChild(css);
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
  // ===== guirlande qui pend (ampoules en chenillard, vague de lumière au toucher) + boules qui se balancent =====
  var GL = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); GL.setAttribute('class', 'nl-gl'); document.body.appendChild(GL);
  var bulbs = [], balls = [], COL = ['#ff4d4d', '#ffd34d', '#4fd66a', '#4da6ff', '#ff8ad8'];
  function garland() {
    var w = innerWidth, seg = Math.max(90, Math.round(w / Math.round(w / 110))), n = Math.round(w / seg), h = '', i, k;
    GL.setAttribute('viewBox', '0 0 ' + w + ' 70'); GL.setAttribute('width', w); GL.setAttribute('height', 70); bulbs = []; balls = [];
    var wire = '', pts = [];
    for (i = 0; i < n; i++) {
      var x0 = i * seg, sag = 16 + (i % 2) * 5; wire += (i ? '' : 'M' + x0 + ' 3 ') + 'Q' + (x0 + seg / 2) + ' ' + (3 + sag * 2) + ' ' + (x0 + seg) + ' 3 ';
      for (k = 0; k < 4; k++) { var t = 0.12 + k * 0.25, x = (1 - t) * (1 - t) * x0 + 2 * (1 - t) * t * (x0 + seg / 2) + t * t * (x0 + seg), y = (1 - t) * (1 - t) * 3 + 2 * (1 - t) * t * (3 + sag * 2) + t * t * 3; pts.push([x, y]); }
    }
    h += '<path d="' + wire + '" fill="none" stroke="#1d1d1d" stroke-width="1.6"/>';
    pts.forEach(function (p, j) {
      var c = COL[j % COL.length], tilt = (j % 2 ? 8 : -8);
      h += '<g class="nl-b" data-x="' + p[0].toFixed(0) + '" style="animation-delay:' + ((j % 5) * 0.32).toFixed(2) + 's"><g transform="translate(' + p[0].toFixed(1) + ' ' + p[1].toFixed(1) + ') rotate(' + tilt + ')"><rect x="-2" y="0" width="4" height="5" rx="1" fill="#2c2c2c"/><ellipse cx="0" cy="11" rx="8.5" ry="9" fill="' + c + '" opacity=".22"/><path d="M-3.4 5 Q-5 12 0 15.5 Q5 12 3.4 5 Z" fill="' + c + '"/><ellipse cx="-1.1" cy="9" rx="1" ry="2.2" fill="#fff" opacity=".7"/></g></g>';
    });
    [[16, 38, '#d3202a'], [w - 16, 46, '#1f8a4c']].forEach(function (b, j) {
      h += '<g class="nl-ball" style="transform-origin:' + b[0] + 'px 0px"><line x1="' + b[0] + '" y1="0" x2="' + b[0] + '" y2="' + (b[1] - 9) + '" stroke="#d9cfc2" stroke-width="1"/><rect x="' + (b[0] - 3) + '" y="' + (b[1] - 12) + '" width="6" height="4" rx="1" fill="#e5b73b"/><circle cx="' + b[0] + '" cy="' + b[1] + '" r="9" fill="' + b[2] + '"/><circle cx="' + (b[0] - 3) + '" cy="' + (b[1] - 3) + '" r="2.4" fill="#fff" opacity=".6"/><path d="M' + (b[0] - 9) + ' ' + b[1] + ' Q' + b[0] + ' ' + (b[1] + 4) + ' ' + (b[0] + 9) + ' ' + b[1] + '" fill="none" stroke="#e5b73b" stroke-width="1.2" opacity=".8"/></g>';
    });
    GL.innerHTML = h; bulbs = [].slice.call(GL.querySelectorAll('.nl-b')); balls = [].slice.call(GL.querySelectorAll('.nl-ball'));
  }
  garland(); var gt; addEventListener('resize', function () { clearTimeout(gt); gt = setTimeout(garland, 200); });
  addEventListener('pointerdown', function (e) {
    var px = e.clientX; bulbs.forEach(function (b) { var d = Math.abs(+b.dataset.x - px); if (d < 520) b.animate([{ transform: 'scale(1)', opacity: .9 }, { transform: 'scale(1.9)', opacity: 1, offset: .35 }, { transform: 'scale(1)', opacity: .9 }], { duration: 650, delay: d * 0.7 }); });
    balls.forEach(function (b) { b.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(' + (px < innerWidth / 2 ? 24 : -24) + 'deg)' }, { transform: 'rotate(0)' }], { duration: 900, easing: 'ease-out' }); });
  }, { passive: true, capture: true });

  // ===== compte à rebours + messages spéciaux =====
  var cd = document.createElement('div'); cd.className = 'nl-cd'; document.body.appendChild(cd);
  function dayInfo() {
    var n = new Date(), y = n.getFullYear(), mo = n.getMonth() + 1, dd = n.getDate();
    if (mo === 12 && dd < 24) { var left = 25 - dd; return { pill: '🎄 J-' + left + ' avant Noël' }; }
    if (mo === 12 && dd === 24) return { pill: '🎅 C\'est le réveillon !', big: ['Joyeux réveillon !', 'Ce soir, la cuisine brille pour la veille de Noël. Merci à toute l\'équipe pour votre travail 🎄'] };
    if (mo === 12 && dd === 25) return { pill: '🎄 Joyeux Noël !', big: ['Joyeux Noël à toute l\'équipe !', 'Merci pour votre énergie toute l\'année. Que cette journée soit belle pour vous et vos familles 🎁'] };
    if (mo === 12 && dd === 31) return { pill: '🥂 Dernier service de l\'année', big: ['Dernier jour de l\'année !', 'Merci pour cette année de travail. Bon réveillon à tous 🥂'] };
    if (mo === 1 && dd === 1) return { pill: '🎆 Bonne année !', big: ['Bonne année !', 'Que cette nouvelle année soit remplie de réussite pour toute l\'équipe PIZZA MUDIO 🎆'] };
    if (mo === 12) return { pill: '🎄 Joyeuses fêtes' };
    return { pill: '🎄 Joyeuses fêtes' };
  }
  var di = dayInfo(); cd.title = 'Enlever la déco de Noël'; cd.textContent = '🎄'; cd.onclick = function () { if (confirm('Enlever la déco de Noël sur cet appareil ?')) { try { localStorage.setItem('nl_off', '1'); } catch (e) {} location.reload(); } };
  if (di.big) {
    var key = 'nl_seen_' + new Date().toISOString().slice(0, 10), seen = false; try { seen = localStorage.getItem(key); } catch (e) {}
    if (!seen) setTimeout(function () {
      var o = document.createElement('div'); o.className = 'nl-modal'; o.innerHTML = '<div class="nl-card"><div style="font-size:54px">🎅</div><h2>' + di.big[0] + '</h2><p>' + di.big[1] + '</p><button class="btn">Merci !</button></div>';
      document.body.appendChild(o); o.querySelector('button').onclick = function () { o.remove(); try { localStorage.setItem(key, '1'); } catch (e) {} };
      for (var i = 0; i < 40; i++) { var s = document.createElement('i'); s.className = 'nl-conf'; s.style.left = Math.random() * 100 + '%'; s.style.background = COL[i % 5]; s.style.animationDelay = (Math.random() * 2) + 's'; s.style.animationDuration = (2.5 + Math.random() * 2) + 's'; o.appendChild(s); }
    }, 1800);
  }

  // ===== sapin qui se décore avec les tâches faites =====
  var OR = [[80, 46], [68, 64], [92, 62], [62, 74], [98, 74], [80, 86], [60, 104], [100, 102], [48, 118], [112, 118], [80, 114], [76, 134], [54, 150], [106, 150], [32, 164], [128, 164]], OC = ['#e63946', '#ffd166', '#4cc9f0', '#f72585', '#ffd166', '#e63946', '#4cc9f0', '#f72585', '#ffd166', '#e63946', '#4cc9f0', '#f72585', '#e63946', '#ffd166', '#4cc9f0', '#f72585'];
  var prevLit = null;
  window.noelTree = function (pct, full) {
    var N = OR.length, lit = full ? N : Math.round(Math.max(0, Math.min(100, pct)) / 100 * N); if (prevLit === null) prevLit = lit;
    var o = OR.map(function (p, i) { var on = i < lit, nw = on && i >= prevLit; return '<g class="nl-o' + (on ? ' on' : '') + (nw ? ' new' : '') + '" style="--k:' + (i - prevLit) + '"><circle cx="' + p[0] + '" cy="' + p[1] + '" r="9" fill="' + OC[i] + '" opacity=".22"/><rect x="' + (p[0] - 1.5) + '" y="' + (p[1] - 7) + '" width="3" height="2.4" fill="#e5b73b"/><circle cx="' + p[0] + '" cy="' + p[1] + '" r="5.2" fill="' + OC[i] + '"/><circle cx="' + p[0] + '" cy="' + p[1] + '" r="5.2" fill="url(#ob)"/></g>'; }).join('');
    var lights = '', nl = Math.round(lit / N * 18); { for (var i = 0; i < nl; i++) { var a = i / 18, y = 40 + a * 120, x = 80 + Math.sin(a * 17) * (14 + a * 52); lights += '<circle class="nl-tl" cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="2.2" fill="' + COL[i % 5] + '" style="animation-delay:' + (i % 4) * 0.25 + 's"/>'; } }
    prevLit = lit;
    return '<div class="nl-tree' + (full ? ' full' : '') + '"><svg viewBox="0 0 190 200" width="150" height="158" aria-label="Sapin de Noël">' +
      '<defs><linearGradient id="tg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#0c4a26"/><stop offset=".4" stop-color="#23925a"/><stop offset=".62" stop-color="#1b7a45"/><stop offset="1" stop-color="#083a1d"/></linearGradient><linearGradient id="tsh" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></linearGradient><pattern id="tn" width="7" height="6" patternUnits="userSpaceOnUse"><path d="M0 6 L3.5 0 L7 6" fill="none" stroke="#06301a" stroke-width="1.1" opacity=".55"/><path d="M1 3 L3.5 -1 M5 3 L8 -1" stroke="#5bc47f" stroke-width=".6" opacity=".35"/></pattern><radialGradient id="tgl" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#ffcf70" stop-opacity=".55"/><stop offset="1" stop-color="#ffcf70" stop-opacity="0"/></radialGradient><radialGradient id="ob" cx=".35" cy=".3" r=".8"><stop offset="0" stop-color="#fff" stop-opacity=".9"/><stop offset=".25" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity=".45"/></radialGradient></defs>' +
      '<ellipse cx="80" cy="100" rx="' + (40 + lit * 3.2) + '" ry="' + (50 + lit * 3.6) + '" fill="url(#tgl)" opacity="' + (lit / N * (full ? 1.15 : .8)).toFixed(2) + '"/>' +
      '<rect x="72" y="168" width="16" height="22" fill="#6b4226"/>' +
      '<path d="M80 92 L142 172 Q80 182 18 172 Z" fill="url(#tg)"/><path d="M80 56 L128 124 Q80 132 32 124 Z" fill="url(#tg)"/><path d="M80 26 L112 82 Q80 88 48 82 Z" fill="url(#tg)"/>' +
      '<path d="M80 92 L142 172 Q80 182 18 172 Z M80 56 L128 124 Q80 132 32 124 Z M80 26 L112 82 Q80 88 48 82 Z" fill="url(#tn)" opacity=".3"/><path d="M18 172 Q80 182 142 172 L130 150 Q80 160 30 150 Z M32 124 Q80 132 128 124 L118 104 Q80 112 42 104 Z" fill="url(#tsh)"/>' +
      '<path d="M80 26 L90 44 Q80 40 70 44 Z M80 56 L96 80 Q86 76 78 82 L66 78 Z M80 92 L100 120 Q86 116 76 124 L60 118 Z" fill="#fff" opacity=".85"/>' +
      o + lights +
      '<g class="nl-star"><path d="M80 8 L84 19 L96 19 L86 26 L90 38 L80 31 L70 38 L74 26 L64 19 L76 19 Z" fill="#ffd34d" stroke="#e5a60f" stroke-width="1"/></g>' +
      '<g transform="translate(150 150)"><rect x="0" y="12" width="30" height="26" fill="#c1121f"/><rect x="12" y="12" width="6" height="26" fill="#ffd34d"/><g class="nl-lid"><rect x="-2" y="4" width="34" height="9" fill="#d3202a"/><rect x="12" y="4" width="6" height="9" fill="#ffd34d"/><path d="M15 4 Q6 -6 11 -6 Q15 -4 15 4 Q15 -4 19 -6 Q24 -6 15 4Z" fill="#ffd34d"/></g></g>' +
      '</svg>' + (full ? '<div class="nl-wish">Joyeux Noël, bravo ! 🎁</div>' : '') + '</div>';
  };

  // ===== traîneau du Père Noël (fin de service, ou de temps en temps ; touche-le pour un cadeau) =====
  var DEER = function (x, y, red) { return '<g transform="translate(' + x + ' ' + y + ')"><g class="nl-leg"><path d="M34 82 L22 104 M40 84 L46 106" stroke="#5a3a20" stroke-width="4.5" stroke-linecap="round" fill="none"/><path d="M70 82 L84 100 M62 84 L58 106" stroke="#4a2f1a" stroke-width="4.5" stroke-linecap="round" fill="none"/></g><ellipse cx="54" cy="72" rx="28" ry="13" fill="#8a5a35"/><ellipse cx="54" cy="78" rx="22" ry="7" fill="#c9a27a" opacity=".6"/><path d="M76 66 Q92 52 96 44" stroke="#8a5a35" stroke-width="11" stroke-linecap="round" fill="none"/><ellipse cx="102" cy="42" rx="12" ry="8.5" transform="rotate(15 102 42)" fill="#8a5a35"/><circle cx="112" cy="44" r="' + (red ? 4.5 : 3.2) + '" fill="' + (red ? '#ff2d2d' : '#3a2414') + '" class="' + (red ? 'nl-nose' : '') + '"/><circle cx="102" cy="38" r="1.6" fill="#1a0f08"/><path d="M96 34 L92 18 M92 18 L84 14 M92 18 L96 8 M100 33 L100 16 M100 16 L108 12 M100 16 L98 6" stroke="#d7b98a" stroke-width="2.6" stroke-linecap="round" fill="none"/><path d="M26 66 Q18 62 20 70" stroke="#8a5a35" stroke-width="5" stroke-linecap="round" fill="none"/></g>'; };
  var SLEIGH = '<svg viewBox="0 0 350 125" width="300" height="107"><g class="nl-sl">' +
    '<path d="M2 108 Q80 116 146 104 Q158 98 150 90" stroke="#e5b73b" stroke-width="3.2" fill="none" stroke-linecap="round"/><path d="M26 96 L26 108 M96 98 L96 108" stroke="#e5b73b" stroke-width="2.5"/>' +
    '<path d="M10 64 L128 64 Q146 64 144 80 Q142 98 114 98 L24 98 Q8 98 8 82 Z" fill="#b3111a" stroke="#e5b73b" stroke-width="2"/><path d="M14 76 L138 76" stroke="#e5b73b" stroke-width="2" opacity=".8"/>' +
    '<ellipse cx="38" cy="56" rx="21" ry="20" fill="#8b5e3c"/><rect x="26" y="34" width="9" height="9" fill="#4cc9f0" transform="rotate(-12 30 38)"/><rect x="38" y="30" width="9" height="9" fill="#ffd166" transform="rotate(10 42 34)"/>' +
    '<ellipse cx="86" cy="54" rx="17" ry="17" fill="#d3202a"/><rect x="70" y="60" width="32" height="5" fill="#222"/><rect x="82" y="60" width="8" height="5" fill="#e5b73b"/><circle cx="90" cy="34" r="9.5" fill="#f1c9a5"/><path d="M80 40 Q90 56 100 40 Q90 44 80 40Z" fill="#fff"/><path d="M79 31 Q92 8 106 26 Q94 22 86 30 Z" fill="#d3202a"/><rect x="78" y="28" width="22" height="5" rx="2.5" fill="#fff"/><circle cx="106" cy="26" r="4.2" fill="#fff"/><path d="M96 50 L118 42" stroke="#d3202a" stroke-width="7" stroke-linecap="round"/><circle cx="120" cy="41" r="4" fill="#fff"/>' +
    '<path d="M144 82 L158 76 L226 72 M226 72 L290 66" stroke="#e8d08a" stroke-width="1.6" fill="none"/>' +
    DEER(150, 0, false) + DEER(222, -4, true) + '</g></svg>';
  var GIFTS = ['🎁 Le Père Noël te remercie : tu as bien travaillé !', '🎁 Cadeau : une pizza imaginaire, zéro calorie 🍕', '🎁 Bonus : un high-five virtuel ✋', '🎁 Le Père Noël dit : « Cette cuisine brille plus que mon traîneau ! »', '🎁 Surprise : tu es sur la liste des gentils !', '🎁 Un renne t\'a trouvé très efficace aujourd\'hui 🦌'];
  var flying = false;
  function toast(m) { var t = document.createElement('div'); t.className = 'nl-toast'; t.textContent = m; document.body.appendChild(t); setTimeout(function () { t.classList.add('out'); setTimeout(function () { t.remove(); }, 500); }, 4200); t.onclick = function () { t.remove(); }; }
  window.noelSleigh = function (top) {
    if (flying || document.hidden) return; flying = true;
    var el = document.createElement('div'); el.className = 'nl-fly' + (top ? ' top' : ''); el.innerHTML = SLEIGH; document.body.appendChild(el);
    var W = innerWidth, y0 = Math.round(innerHeight * (0.12 + Math.random() * 0.28)), A = 18 + Math.random() * 14, dur = 7500 + W * 4;
    var kf = []; for (var i = 0; i <= 12; i++) kf.push({ transform: 'translate(' + (-330 + (W + 360) * i / 12) + 'px,' + (y0 + Math.sin(i * 0.9) * A) + 'px) rotate(' + (Math.cos(i * 0.9) * -3) + 'deg)' });
    var an = el.animate(kf, { duration: dur, easing: 'linear' }), sp = setInterval(function () {
      var r = el.getBoundingClientRect(), s = document.createElement('i'); s.className = 'nl-spk'; s.style.left = (r.left + 10 + Math.random() * 20) + 'px'; s.style.top = (r.top + 60 + Math.random() * 30) + 'px'; s.style.background = ['#ffd34d', '#fff', '#ffb347'][i = (i + 1) % 3]; document.body.appendChild(s); setTimeout(function () { s.remove(); }, 1100);
    }, 70);
    el.onclick = function () { el.onclick = null; toast(GIFTS[Math.floor(Math.random() * GIFTS.length)]); for (var k = 0; k < 14; k++) { var s = document.createElement('i'); s.className = 'nl-spk big'; var r = el.getBoundingClientRect(); s.style.left = (r.left + 120) + 'px'; s.style.top = (r.top + 50) + 'px'; s.style.setProperty('--dx', (Math.random() * 160 - 80) + 'px'); s.style.setProperty('--dy', (Math.random() * 120 + 20) + 'px'); s.style.background = COL[k % 5]; document.body.appendChild(s); (function (q) { setTimeout(function () { q.remove(); }, 1200); })(s); } };
    an.onfinish = function () { clearInterval(sp); el.remove(); flying = false; };
  };
  if (!/admin/.test(location.pathname)) (function again(first) { setTimeout(function () { var ov = document.querySelector('.over,.nl-modal'); if (!ov) window.noelSleigh(false); again(false); }, first ? 30000 + Math.random() * 30000 : 150000 + Math.random() * 180000); })(true);

  // ===== cheminée avec la flamme du logo (écrans de connexion) =====
  var fp = document.createElement('div'); fp.className = 'nl-fp'; fp.style.display = 'none';
  var FB = '<defs><linearGradient id="fw" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8d3f2a"/><stop offset="1" stop-color="#5a2418"/></linearGradient><radialGradient id="fi" cx=".5" cy=".9" r=".8"><stop offset="0" stop-color="#5a2a10"/><stop offset=".5" stop-color="#1d0e08"/><stop offset="1" stop-color="#0b0605"/></radialGradient><linearGradient id="fb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7a4a2a"/><stop offset="1" stop-color="#3b200f"/></linearGradient></defs>';
  fp.innerHTML = '<div class="nl-glow"></div><div class="nl-fpw"><svg viewBox="0 0 320 170" width="280" height="149" style="position:absolute;left:0;top:0">' + FB +
    '<rect x="14" y="40" width="292" height="130" rx="4" fill="url(#fw)"/><g stroke="#3d170e" stroke-width="1.2" opacity=".6"><path d="M14 66 H306 M14 92 H306 M14 118 H306 M14 144 H306"/><path d="M60 40 V66 M120 40 V66 M200 40 V66 M260 40 V66 M30 66 V92 M90 66 V92 M160 66 V92 M230 66 V92 M290 66 V92 M60 92 V118 M120 92 V118 M200 92 V118 M260 92 V118"/></g>' +
    '<path d="M70 170 V84 Q70 58 160 58 Q250 58 250 84 V170 Z" fill="url(#fi)"/><path d="M70 170 V84 Q70 58 160 58 Q250 58 250 84 V170" fill="none" stroke="#3a2418" stroke-width="5"/></svg>' +
    '<canvas width="140" height="120" style="position:absolute;left:70px;bottom:8px;width:140px;height:120px"></canvas>' +
    '<svg viewBox="0 0 320 170" width="280" height="149" style="position:absolute;left:0;top:0">' + FB +
    '<ellipse cx="160" cy="160" rx="66" ry="8" fill="#ff8a2b" opacity=".4" class="nl-glow2"/>' +
    '<rect x="100" y="146" width="120" height="14" rx="7" fill="url(#fb)"/><rect x="92" y="155" width="136" height="12" rx="6" fill="#4a2814"/><path d="M104 150 Q160 143 216 150" stroke="#ff7a1a" stroke-width="2" fill="none" opacity=".7" class="nl-glow2"/><circle cx="102" cy="152" r="5.5" fill="#6b4226"/><circle cx="218" cy="152" r="5.5" fill="#6b4226"/>' +
    '<rect x="4" y="26" width="312" height="16" rx="4" fill="#8b5a2b"/><rect x="4" y="26" width="312" height="5" rx="2" fill="#b07a3e"/>' +
    [[50, '#d3202a'], [160, '#1f8a4c'], [270, '#f4f1e8']].map(function (s, i) { return '<g class="nl-sk" style="transform-origin:' + s[0] + 'px 42px;animation-delay:' + i * 0.5 + 's"><path d="M' + (s[0] - 11) + ' 42 V70 Q' + (s[0] - 11) + ' 86 ' + (s[0] - 25) + ' 90 Q' + (s[0] - 6) + ' 98 ' + (s[0] + 6) + ' 86 Q' + (s[0] + 11) + ' 78 ' + (s[0] + 11) + ' 70 V42 Z" fill="' + s[1] + '" stroke="#00000033"/><rect x="' + (s[0] - 13) + '" y="38" width="26" height="9" rx="4.5" fill="#fff"/></g>'; }).join('') + '</svg></div>';
  document.body.appendChild(fp);
  setInterval(function () {
    var lg = document.querySelector('#app img.logo.big'), en = lg && lg.closest('.enter, div'), show = false;
    if (lg && !/admin/.test(location.pathname) && !document.querySelector('.over,.nl-modal')) { var bt = 0; document.querySelectorAll('#app .enter > *').forEach(function (c) { var r = c.getBoundingClientRect(); if (r.height && r.bottom > bt) bt = r.bottom; }); show = innerHeight - bt > 175 && innerHeight > 620; }
    fp.style.display = show ? '' : 'none';
  }, 600);

  // neige
  var cv = document.createElement('canvas'); cv.className = 'nl-snow'; document.body.appendChild(cv);
  var cx = cv.getContext('2d'), W = 0, H = 0, F = [], dpr = 1;
  function size() { W = innerWidth; H = innerHeight; cv.width = W * dpr; cv.height = H * dpr; cx.setTransform(dpr, 0, 0, dpr, 0, 0); }
  size(); addEventListener('resize', size);
  var spr = document.createElement('canvas'); spr.width = spr.height = 64; (function () { var g = spr.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(.35, 'rgba(255,255,255,.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); })();
  var N = Math.min(70, Math.round(W / 8));
  for (var i = 0; i < N; i++) { var L = i % 10 < 6 ? 0 : (i % 10 < 9 ? 1 : 2); F.push({ L: L, x: Math.random() * W, y: Math.random() * H, r: L === 0 ? 1.2 + Math.random() * 1.2 : L === 1 ? 2.4 + Math.random() * 2 : 7 + Math.random() * 7, s: L === 0 ? 0.35 + Math.random() * 0.4 : L === 1 ? 0.9 + Math.random() * 0.8 : 1.7 + Math.random() * 1.2, p: Math.random() * 6.28, a: L === 0 ? 0.55 : L === 1 ? 0.85 : 0.35 }); }
  var calm = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches, T0 = Date.now();
  // feu réaliste (particules additives) dans la cheminée
  var fc = fp.querySelector('canvas'), fx = fc.getContext('2d'), FP = [];
  function fire() {
    var w = fc.width, h = fc.height; fx.globalCompositeOperation = 'source-over'; fx.clearRect(0, 0, w, h); fx.globalCompositeOperation = 'lighter';
    for (var k = 0; k < 7; k++) FP.push({ x: w / 2 + (Math.random() - .5) * w * .42, y: h - 8, vx: (Math.random() - .5) * .5, vy: -(1.1 + Math.random() * 1.5), life: 0, max: 38 + Math.random() * 30, r: 9 + Math.random() * 11, e: Math.random() < .07 });
    for (var i = FP.length - 1; i >= 0; i--) {
      var q = FP[i]; q.life++; var t = q.life / q.max; if (t >= 1) { FP.splice(i, 1); continue; }
      q.x += q.vx + Math.sin(q.life * .22 + i) * .45 + (w / 2 - q.x) * .012; q.y += q.vy * (q.e ? 1.3 : 1);
      if (q.e) { fx.fillStyle = 'rgba(255,' + (150 + Math.random() * 60 | 0) + ',50,' + (1 - t) + ')'; fx.fillRect(q.x, q.y, 1.6, 1.6); continue; }
      var rr = q.r * (1 - t * .75), R = t < .25 ? 255 : 255, G = Math.round(t < .25 ? 235 - t * 200 : 185 - (t - .25) * 230), B = Math.round(t < .15 ? 150 - t * 600 : 30), al = (t < .15 ? t / .15 : 1 - (t - .15) / .85) * .55;
      var g = fx.createRadialGradient(q.x, q.y, 0, q.x, q.y, rr); g.addColorStop(0, 'rgba(' + R + ',' + Math.max(40, G) + ',' + Math.max(0, B) + ',' + al + ')'); g.addColorStop(1, 'rgba(255,60,0,0)'); fx.fillStyle = g; fx.beginPath(); fx.arc(q.x, q.y, rr, 0, 6.283); fx.fill();
    }
  }
  var fr = 0, lastT = 0, scr = false; addEventListener('scroll', function () { scr = true; }, { passive: true, capture: true });
  function loop(ts) {
    if (ts - lastT < 30) { requestAnimationFrame(loop); return; } lastT = ts; fr++; // ~30 images/s suffisent pour la neige (l'appli reste fluide)
    if (!document.hidden) {
      cx.clearRect(0, 0, W, H);
      if (!calm) {
        var wind = Math.sin((Date.now() - T0) / 4200) * .7 + Math.sin((Date.now() - T0) / 1300) * .25;
        for (var i = 0; i < F.length; i++) {
          var f = F[i]; f.y += f.s; f.p += 0.02; f.x += Math.sin(f.p) * (f.L === 2 ? .7 : .35) + wind * (f.L === 0 ? .35 : f.L === 1 ? .7 : 1.2);
          if (f.y > H + 12) { f.y = -12; f.x = Math.random() * W; } if (f.x > W + 14) f.x = -12; if (f.x < -14) f.x = W + 12;
          cx.globalAlpha = f.a; cx.drawImage(spr, f.x - f.r, f.y - f.r, f.r * 2, f.r * 2);
        }
        cx.globalAlpha = 1;
        if (fp.style.display !== 'none') fire();
      }
      if (scr || fr % 8 === 0) { scr = false; sync(); } // le bonnet suit le logo : mis à jour au défilement et quelques fois par seconde, pas à chaque image
    }
    requestAnimationFrame(loop);
  }
  loop();
})();
