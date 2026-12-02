// Gadgets : confettis géants + mascotte qui danse, météo et blague du jour sur l'écran de connexion, thèmes de fêtes
(function () {
  var RM = false; try { RM = matchMedia('(prefers-reduced-motion: reduce)').matches; } catch (e) {}
  var qs = location.search, adminPage = /admin/.test(location.pathname);
  function lsg(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lss(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  // ---------- 2. Confettis géants + mascotte qui danse ----------
  var SIMPLE = lsg('simple') === '1';
  window.funBigParty = function (over) {
    if (RM || SIMPLE) return;
    try {
      if (window.funMascot && over) {
        var d = document.createElement('div'); d.className = 'ex-dance';
        d.innerHTML = window.funMascot({ pct: 100, rem: 0, allDone: true, closed: true }).replace(/<button[\s\S]*?<\/button>/, '');
        over.insertBefore(d, over.firstChild);
      }
      var c = document.createElement('canvas'); c.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;z-index:60;pointer-events:none';
      var W = c.width = innerWidth, H = c.height = innerHeight; document.body.appendChild(c); var x = c.getContext('2d');
      var COL = ['#ffd34d', '#ff8a2b', '#e8412c', '#2fbf68', '#ffffff', '#3aa0ff', '#ff5fa2'], P = [];
      function burst(px, py, n, ang, spread) { for (var i = 0; i < n; i++) { var a = ang + (Math.random() - .5) * spread, v = 9 + Math.random() * 11; P.push({ x: px, y: py, vx: Math.cos(a) * v, vy: Math.sin(a) * v, w: 6 + Math.random() * 7, h: 3 + Math.random() * 5, r: Math.random() * 6, vr: (Math.random() - .5) * .4, c: COL[(Math.random() * COL.length) | 0], t: 0, rain: false }); } }
      burst(0, H * .75, 110, -Math.PI / 3, 1.0); burst(W, H * .75, 110, -Math.PI * 2 / 3, 1.0);
      var t0 = Date.now(), last = 0;
      (function tick() {
        var el = Date.now() - t0; x.clearRect(0, 0, W, H);
        if (el < 3500 && el - last > 90) { last = el; for (var i = 0; i < 6; i++) P.push({ x: Math.random() * W, y: -10, vx: (Math.random() - .5) * 2, vy: 2 + Math.random() * 3, w: 6 + Math.random() * 6, h: 3 + Math.random() * 4, r: Math.random() * 6, vr: (Math.random() - .5) * .3, c: COL[(Math.random() * COL.length) | 0], t: 0, rain: true }); }
        P = P.filter(function (p) { return p.y < H + 30; });
        P.forEach(function (p) { p.vy += p.rain ? .04 : .35; p.vx *= .985; if (!p.rain) p.vy *= .985; p.x += p.vx; p.y += p.vy; p.r += p.vr; x.save(); x.translate(p.x, p.y); x.rotate(p.r); x.fillStyle = p.c; x.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 1); x.restore(); });
        if (el < 9000 && P.length) requestAnimationFrame(tick); else c.remove();
      })();
    } catch (e) {}
  };

  // ---------- 4 + 5. Météo de La Réunion et blague du jour sur l'écran de connexion ----------
  var WM = function (code, t) {
    if (code === 0) return t >= 30 ? ['☀️', 'Grand soleil et il fait chaud, pensez à boire !'] : ['☀️', 'Grand soleil, belle journée pizza !'];
    if (code <= 2) return ['🌤️', 'Quelques nuages, belle journée pour la pizza !'];
    if (code === 3) return ['☁️', 'Ciel couvert, mais la pâte lève quand même !'];
    if (code <= 48) return ['🌫️', 'Brouillard dehors, on est bien au chaud !'];
    if (code <= 57) return ['🌦️', 'Petite bruine, parfait pour une soirée pizza !'];
    if (code <= 67 || (code >= 80 && code <= 82)) return ['🌧️', 'Il pleut dehors, vive la pizza au chaud !'];
    if (code >= 95) return ['⛈️', 'Orage dehors, la chaleur est dans le four !'];
    return ['🌈', 'Belle journée pour une pizza !'];
  };
  function meteo(cb) {
    try { var c = JSON.parse(sessionStorage.getItem('ex_meteo') || 'null'); if (c && Date.now() - c.t < 1800000) return cb(c.d); } catch (e) {}
    fetch('https://api.open-meteo.com/v1/forecast?latitude=-21.28&longitude=55.52&current=temperature_2m,weather_code&timezone=Indian%2FReunion').then(function (r) { return r.json(); }).then(function (j) {
      var d = { t: Math.round(j.current.temperature_2m), c: j.current.weather_code }; try { sessionStorage.setItem('ex_meteo', JSON.stringify({ t: Date.now(), d: d })); } catch (e) {} cb(d);
    }).catch(function () {});
  }
  function joke(cb) {
    var k = 'ex_joke_' + new Date().toISOString().slice(0, 10), c = lsg(k); if (c) return cb(c);
    fetch('api.php?a=fun_daily', { headers: { 'X-EQ': '1' } }).then(function (r) { return r.json(); }).then(function (j) { if (j && j.joke) { lss(k, j.joke); cb(j.joke); } }).catch(function () {});
  }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (m) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]; }); }
  function mountLogin() {
    var lg = document.querySelector('#app .enter img.logo.big'); if (!lg || adminPage) return;
    var en = lg.parentNode; if (en.querySelector('.ex-box') || en.dataset.exBusy) return; en.dataset.exBusy = '1';
    var box = document.createElement('div'); box.className = 'ex-box'; var after = en.querySelector('.eyebrow') || lg; after.parentNode.insertBefore(box, after.nextSibling);
    meteo(function (d) { var w = WM(d.c, d.t), el = document.createElement('div'); el.className = 'ex-w'; el.innerHTML = '<span class="ex-wi">' + w[0] + '</span><span><b>' + d.t + '°</b> · ' + esc(w[1]) + '</span>'; box.insertBefore(el, box.firstChild); });
    joke(function (t) { var el = document.createElement('div'); el.className = 'ex-j'; el.innerHTML = '<small>😄 Blague du jour</small><div>' + esc(t) + '</div>'; box.appendChild(el); });
  }
  setInterval(function () { var e = document.querySelector('#app .enter'); if (e && !document.querySelector('#app .enter img.logo.big')) return; mountLogin(); }, 1200);

  // ---------- 9. Thèmes de fêtes ----------
  function easter(y) { var a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1; return new Date(y, mo - 1, da); }
  function nth(y, mo, wd, n) { var d = new Date(y, mo, 1); while (d.getDay() !== wd) d.setDate(d.getDate() + 1); d.setDate(d.getDate() + 7 * (n - 1)); return d; }
  function same(a, b) { return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate(); }
  function themeFor(d) {
    var y = d.getFullYear(), m = d.getMonth() + 1, j = d.getDate(), es = easter(y), eo = new Date(es); eo.setDate(es.getDate() + 1), eb = new Date(es); eb.setDate(es.getDate() - 1);
    var lm = new Date(y, 4, 31); while (lm.getDay() !== 0) lm.setDate(lm.getDate() - 1);
    if (m === 2 && j === 14) return { k: 'valentin', t: 'Joyeuse Saint-Valentin !', e: ['💘', '💖', '🌹'], c: '#ff5fa2' };
    if (same(d, es) || same(d, eo) || same(d, eb)) return { k: 'paques', t: 'Joyeuses Pâques !', e: ['🐣', '🥚', '🌷'], c: '#ffd34d' };
    if (m === 5 && j === 1) return { k: 'travail', t: 'Bonne fête du travail !', e: ['🌼', '💐'], c: '#5ee08a' };
    if (same(d, lm)) return { k: 'meres', t: 'Bonne fête des mamans !', e: ['💐', '💖', '🌸'], c: '#ff8ab8' };
    if (same(d, nth(y, 5, 0, 3))) return { k: 'peres', t: 'Bonne fête des papas !', e: ['👔', '⭐', '🍕'], c: '#3aa0ff' };
    if (m === 7 && j === 14) return { k: 'fn', t: 'Bonne fête nationale !', e: ['🎆', '🎇', '🇫🇷'], c: '#3aa0ff' };
    if (m === 8 && j === 15) return { k: 'assomption', t: 'Bon jour férié !', e: ['☀️', '🌴'], c: '#ffd34d' };
    if (m === 10 && j === 31) return { k: 'halloween', t: 'Joyeux Halloween !', e: ['🎃', '👻', '🦇'], c: '#ff8a2b' };
    if (m === 11 && j === 1) return { k: 'toussaint', t: 'Toussaint', e: ['🕯️', '🌼'], c: '#c9b36b' };
    if (m === 12 && j === 20) return { k: 'kaf', t: 'Bonne fête Kaf, La Réunion !', e: ['🇷🇪', '🌺', '✊'], c: '#e8412c' };
    if ((m === 12 && j >= 1) || (m === 1 && j <= 6)) return null; // Noël a sa propre déco
    if (m === 1 && j === 1) return { k: 'an', t: 'Bonne année !', e: ['🎆', '🥂', '✨'], c: '#ffd34d' };
    return null;
  }
  var tq = (qs.match(/[?&]fete=(\w+)/) || [])[1], now = new Date(), TH = null;
  if (tq) { var T = { halloween: [10, 31], valentin: [2, 14], paques: null, kaf: [12, 20], fn: [7, 14], meres: null }; if (T[tq]) TH = themeFor(new Date(now.getFullYear(), T[tq][0] - 1, T[tq][1])); else if (tq === 'paques') TH = themeFor(easter(now.getFullYear())); }
  else TH = themeFor(now);
  var dayKey = 'ex_fete_off_' + now.toISOString().slice(0, 10);
  function fete() {
    if (!TH || SIMPLE || adminPage || lsg(dayKey) === '1' && !tq) return;
    var css = document.createElement('style'); css.id = 'ex-fete-css';
    css.textContent = '.ex-fb{position:fixed;top:calc(8px + env(safe-area-inset-top,0));left:50%;transform:translateX(-50%);z-index:8;padding:6px 14px;border-radius:99px;background:rgba(20,16,18,.82);border:1px solid ' + TH.c + ';color:#fff;font-weight:800;font-size:13px;white-space:nowrap;box-shadow:0 0 18px ' + TH.c + '66;animation:exfb 3s ease-in-out infinite;cursor:pointer}' +
      '@keyframes exfb{0%,100%{box-shadow:0 0 10px ' + TH.c + '44}50%{box-shadow:0 0 22px ' + TH.c + '99}}' +
      '.ex-fp{position:fixed;top:-30px;z-index:6;pointer-events:none;animation:exfall linear forwards;will-change:transform}@keyframes exfall{to{transform:translateY(112vh) rotate(var(--r))}}' +
      'body::after{content:"";position:fixed;inset:0;z-index:5;pointer-events:none;box-shadow:inset 0 0 90px ' + TH.c + '33}';
    document.head.appendChild(css);
    var b = document.createElement('div'); b.className = 'ex-fb'; b.textContent = TH.e[0] + ' ' + TH.t + ' ' + TH.e[0]; b.title = 'Toucher pour enlever'; b.onclick = function () { lss(dayKey, '1'); b.remove(); css.remove(); document.querySelectorAll('.ex-fp').forEach(function (n) { n.remove(); }); clearInterval(iv); }; document.body.appendChild(b);
    function drop() { var p = document.createElement('span'); p.className = 'ex-fp'; p.textContent = TH.e[(Math.random() * TH.e.length) | 0]; p.style.left = Math.random() * 100 + '%'; p.style.fontSize = 14 + Math.random() * 16 + 'px'; var dur = 7 + Math.random() * 7; p.style.animationDuration = dur + 's'; p.style.setProperty('--r', (Math.random() * 500 - 250) + 'deg'); p.style.opacity = .85; document.body.appendChild(p); setTimeout(function () { p.remove(); }, dur * 1000 + 100); }
    var iv = RM ? 0 : setInterval(function () { if (document.hidden || document.querySelectorAll('.ex-fp').length > 16) return; drop(); }, 900);
    if (RM) clearInterval(iv);
  }
  if (document.body) fete(); else addEventListener('DOMContentLoaded', fete);

  var css2 = document.createElement('style');
  css2.textContent = '.ex-dance{animation:exd .55s ease-in-out infinite alternate;transform-origin:50% 100%;pointer-events:none}.ex-dance .fx-card{border:0;background:none;padding:0;margin:0;flex-direction:column;text-align:center}.ex-dance .fx-m{transform:scale(1.9);margin:26px 0 14px;animation:none}.ex-dance .fx-say{display:none}.ex-dance .fx-chr{display:none}' +
    '@keyframes exd{from{transform:rotate(-9deg) translateY(0)}to{transform:rotate(9deg) translateY(-12px)}}' +
    '.ex-box{display:flex;flex-direction:column;gap:8px;margin:10px 0 4px;width:100%;max-width:360px}.ex-w{display:flex;align-items:center;gap:10px;padding:8px 12px;border:1px solid var(--bd,#333);border-radius:16px;background:rgba(255,255,255,.04);font-size:14px;line-height:1.3;animation:exin .5s ease both}.ex-wi{font-size:26px}' +
    '.ex-j{padding:8px 12px;border:1px dashed var(--gold,#c9a24a);border-radius:16px;font-size:13px;line-height:1.4;animation:exin .5s .15s ease both}.ex-j small{display:block;color:var(--gold,#c9a24a);font-weight:700;margin-bottom:2px}@keyframes exin{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}';
  document.head.appendChild(css2);
})();
