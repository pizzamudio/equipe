// Gadgets de l'écran Service : mascotte, sons et vibrations, chrono avec record de rapidité
(function () {
  var OFF = false; try { OFF = localStorage.getItem('fx_off') === '1'; } catch (e) {}
  var AC = null, last = { pct: null };
  function ctx() { try { if (!AC) AC = new (window.AudioContext || window.webkitAudioContext)(); if (AC.state === 'suspended') AC.resume(); } catch (e) {} return AC; }
  ['pointerdown', 'touchstart', 'click'].forEach(function (ev) { addEventListener(ev, function () { if (!OFF) ctx(); }, { passive: true, capture: true }); }); // iPhone : le son n'est autorisé qu'après un toucher
  function tone(f, t0, d, vol, type) {
    var c = ctx(); if (!c) return; var o = c.createOscillator(), g = c.createGain(); o.type = type || 'sine'; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, c.currentTime + t0); g.gain.exponentialRampToValueAtTime(vol || 0.18, c.currentTime + t0 + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + t0 + d);
    o.connect(g); g.connect(c.destination); o.start(c.currentTime + t0); o.stop(c.currentTime + t0 + d + 0.05);
  }
  function buzz(p) { try { if (navigator.vibrate) navigator.vibrate(p); } catch (e) {} }
  window.funDing = function () { if (OFF) return; tone(880, 0, 0.16, 0.16); tone(1318, 0.09, 0.22, 0.14); buzz(18); };
  window.funFanfare = function () { if (OFF) return; [523, 659, 784, 1047].forEach(function (f, i) { tone(f, i * 0.11, 0.3, 0.16, 'triangle'); }); tone(1047, 0.5, 0.6, 0.14, 'triangle'); buzz([30, 40, 30, 40, 90]); };
  window.funRecord = function () { if (OFF) return; [523, 659, 784, 1047, 1319, 1568].forEach(function (f, i) { tone(f, i * 0.09, 0.28, 0.15, 'triangle'); }); tone(1568, 0.62, 0.9, 0.14, 'sine'); buzz([40, 40, 40, 40, 40, 40, 120]); };
  var fm = function (s) { s = Math.max(0, Math.round(s)); var m = Math.floor(s / 60), r = s % 60; return (m < 100 ? ('0' + m).slice(-2) : m) + ':' + ('0' + r).slice(-2); };
  var MSG = {
    start: ['Allez, on démarre ! 🍕', 'La pâte est prête, à toi de jouer !', 'C\'est parti pour un service propre !'],
    low: ['Bon début, continue !', 'Ça avance, bravo !', 'Super, un pas après l\'autre !'],
    mid: ['Tu gères, plus que la moitié !', 'Ça sent bon la cuisine propre !', 'Beau boulot, on continue !'],
    high: ['Presque fini, courage !', 'La ligne d\'arrivée est là !', 'Encore un effort, tu y es presque !'],
    done: ['Service terminé, bravo l\'équipe ! 🎉', 'Cuisine impeccable, merci ! 🍕', 'Quel travail ! Tout brille ! ✨'],
    closed: ['À demain, belle équipe ! 👋', 'Service bouclé, bonne soirée !']
  };
  function pick(a, n) { return a[(n * 7 + 3) % a.length]; }
  // mascotte : une pizza avec un chapeau de chef
  function face(happy, cheer) {
    var eyes = happy ? '<path d="M33 47 Q38 41 43 47 M57 47 Q62 41 67 47" fill="none" stroke="#2b1b10" stroke-width="3.2" stroke-linecap="round"/>' : '<g class="fx-eyes"><ellipse cx="38" cy="47" rx="4" ry="5" fill="#2b1b10"/><ellipse cx="62" cy="47" rx="4" ry="5" fill="#2b1b10"/><circle cx="39.4" cy="45" r="1.4" fill="#fff"/><circle cx="63.4" cy="45" r="1.4" fill="#fff"/></g>';
    var mouth = cheer ? '<path d="M38 60 Q50 76 62 60 Z" fill="#7a1e1e"/><path d="M42 66 Q50 72 58 66" fill="#ff7b7b"/>' : '<path d="M39 61 Q50 70 61 61" fill="none" stroke="#2b1b10" stroke-width="3" stroke-linecap="round"/>';
    return '<svg viewBox="0 0 100 104" width="68" height="71" aria-hidden="true"><ellipse cx="50" cy="100" rx="28" ry="3.5" fill="#000" opacity=".25"/>' +
      '<circle cx="50" cy="60" r="38" fill="#e3a23d"/><circle cx="50" cy="60" r="33" fill="#ffd25e"/><circle cx="50" cy="60" r="33" fill="none" stroke="#f0b94a" stroke-width="2" stroke-dasharray="3 5"/>' +
      '<circle cx="27" cy="62" r="8" fill="#c1272d"/><circle cx="73" cy="62" r="8" fill="#c1272d"/><circle cx="25" cy="60" r="2" fill="#e24b50" opacity=".7"/><circle cx="71" cy="60" r="2" fill="#e24b50" opacity=".7"/><circle cx="54" cy="78" r="3" fill="#2e8b57"/><circle cx="64" cy="76" r="2.4" fill="#2e8b57"/>' +
      eyes + '<path d="M36 55 Q50 51 64 55 Q56 59 50 57 Q44 59 36 55Z" fill="#5a3a1a"/>' + mouth +
      '<g class="fx-hat"><path d="M26 30 Q22 16 34 16 Q36 6 48 9 Q58 2 66 10 Q80 8 78 20 Q84 30 74 32 L26 32 Z" fill="#fff" stroke="#e1d8cb" stroke-width="1.5"/><rect x="28" y="28" width="46" height="9" rx="3" fill="#f6f1ea" stroke="#e1d8cb" stroke-width="1.2"/></g></svg>';
  }
  window.funMascot = function (o) {
    try { if (localStorage.getItem('simple') === '1') return ''; } catch (e) {}
    var pct = o.pct, rem = o.rem, done = o.allDone, closed = o.closed, cur = o.nDone || 0, m;
    if (closed) m = pick(MSG.closed, cur); else if (done) m = pick(MSG.done, cur); else if (pct <= 0) m = pick(MSG.start, 0); else if (rem > 0 && rem <= 2) m = 'Plus que ' + rem + ' tâche' + (rem > 1 ? 's' : '') + ' ! 💪'; else if (pct < 34) m = pick(MSG.low, cur); else if (pct < 67) m = pick(MSG.mid, cur); else m = pick(MSG.high, cur);
    var hop = last.pct !== null && pct > last.pct ? ' fx-hop' : ''; last.pct = pct;
    var ch = o.chrono, cr = '';
    if (ch && ch.start && !closed) cr = '<div class="fx-chr" data-at="' + (ch.at || '') + '" data-st="' + (ch.start - ch.now) + '" data-best="' + (ch.best || '') + '"><span class="fx-t">⏱ --:--</span>' + (ch.best ? '<span class="fx-b"> · record ' + fm(ch.best) + ' 🏆</span>' : '') + '</div>';
    else if (ch && ch.dur && closed) cr = '<div class="fx-chr">⏱ Bouclé en <b>' + fm(ch.dur) + '</b>' + (ch.best ? ' · record ' + fm(ch.best) + ' 🏆' : '') + '</div>';
    return '<div class="fx-card' + (done ? ' fx-win' : '') + '"><div class="fx-m' + hop + '">' + face(done || closed, done) + '</div><div class="fx-b2"><div class="fx-say">' + m + '</div>' + cr + '</div><button type="button" class="fx-snd" data-fxsnd aria-label="Son">' + (OFF ? '🔇' : '🔊') + '</button></div>';
  };
  document.addEventListener('click', function (e) {
    var b = e.target.closest && e.target.closest('[data-fxsnd]'); if (!b) return;
    OFF = !OFF; try { localStorage.setItem('fx_off', OFF ? '1' : '0'); } catch (x) {} document.querySelectorAll('[data-fxsnd]').forEach(function (x) { x.textContent = OFF ? '🔇' : '🔊'; }); if (!OFF) window.funDing();
  });
  var t0 = Date.now();
  setInterval(function () { // le chrono tourne en direct (basé sur l'heure du serveur)
    document.querySelectorAll('.fx-chr[data-st]').forEach(function (el) {
      var st = +el.dataset.st, el0 = +el.dataset.t0 || (el.dataset.t0 = Date.now()), sec = (Date.now() - el0) / 1000 - st, best = +el.dataset.best || 0, t = el.querySelector('.fx-t');
      if (t && sec < 0) { t.textContent = '⏱ départ à ' + (el.dataset.at || '').replace(':', 'h'); t.style.color = '#aaa'; } else if (t) { t.textContent = '⏱ ' + fm(sec); t.style.color = best && sec > best ? '#ff9b5c' : '#5ee08a'; }
    });
  }, 1000);
  window.funPrevPct = function () { return last.pct; };
  var css = document.createElement('style');
  css.textContent = '.fx-card{display:flex;align-items:center;gap:10px;margin:2px 0 12px;padding:8px 40px 8px 10px;border:1px solid var(--bd,#333);border-radius:20px;background:rgba(255,255,255,.03);position:relative}' +
    '.fx-m{flex:none;animation:fxf 3.2s ease-in-out infinite}.fx-hop{animation:fxh .7s cubic-bezier(.2,1.6,.4,1)}.fx-win .fx-m{animation:fxd .6s ease-in-out infinite alternate}' +
    '@keyframes fxf{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}@keyframes fxh{0%{transform:translateY(0) scale(1)}40%{transform:translateY(-14px) scale(1.12) rotate(-6deg)}100%{transform:translateY(0) scale(1)}}@keyframes fxd{from{transform:rotate(-8deg) translateY(0)}to{transform:rotate(8deg) translateY(-6px)}}' +
    '.fx-eyes{animation:fxb 4.2s infinite;transform-box:fill-box;transform-origin:center}@keyframes fxb{0%,92%,100%{transform:scaleY(1)}95%{transform:scaleY(.1)}}.fx-hat{transform-box:fill-box;transform-origin:50% 100%;animation:fxw 3.8s ease-in-out infinite}@keyframes fxw{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(3deg)}}' +
    '.fx-b2{min-width:0}.fx-say{font-weight:800;font-size:16px;line-height:1.25}.fx-chr{margin-top:3px;font-weight:700;font-size:13px;color:var(--mut,#aaa)}.fx-t{font-variant-numeric:tabular-nums}' +
    '.fx-snd{position:absolute;right:8px;top:8px;width:30px;height:30px;border-radius:50%;border:1px solid var(--bd,#333);background:transparent;font-size:14px;padding:0}.fx-win{border-color:#2fbf68}';
  document.head.appendChild(css);
})();
