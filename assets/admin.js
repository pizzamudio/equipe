'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');
const FLAME = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-9z"/></svg>';
const SVCN = { midi: 'Service du midi', soir: 'Service du soir', both: 'Midi et soir' };
let SM = '', IVP = '', IVE = null, PW = '', SITES = {}, tab = 'tour', pend = { alerts: 0, reports: 0, verif: 0 }, tsite = '400';

async function api(a, o = {}) {
  const url = 'api.php?a=' + a + (o.q ? '&' + new URLSearchParams(o.q) : '');
  const init = { credentials: 'same-origin', headers: { 'X-EQ': '1' } };
  if (o.body) { init.method = 'POST'; init.body = JSON.stringify(o.body); init.headers['Content-Type'] = 'application/json'; }
  try { const j = await (await fetch(url, init)).json(); if (j && j.aver) checkVer(j.aver); return j; } catch (e) { return { ok: false, error: 'Pas de connexion.' }; }
}
// la page de gestion se met à jour toute seule : nouvelle version + rafraîchissement des écrans de lecture
const MYV = ((document.querySelector('script[src*="admin.js"]') || {}).src || '').split('v=')[1] || '';
(() => { const e = document.createElement('div'); e.className = 'vtag'; e.textContent = 'Application by GRECH · v' + (MYV && !isNaN(MYV) ? (MYV / 10).toFixed(1) : MYV); (document.body || document.documentElement).appendChild(e); })(); // numéro de version, tout en bas
function idle() { const ae = document.activeElement; return !(ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) && !document.querySelector('.lightbox,.sheet,.modal,[role=dialog]'); }
function checkVer(v) {
  if (!v || !MYV || v === MYV) return;
  if (!idle()) { setTimeout(() => checkVer(v), 5000); return; }
  try { if (sessionStorage.getItem('av') === v) return; sessionStorage.setItem('av', v); } catch (e) {}
  location.reload();
}
document.addEventListener('click', async (e) => { const a = e.target.closest && e.target.closest('[data-as]'); if (!a) return; e.preventDefault(); const r = await api('view_as', { body: { id: +a.dataset.as } }); if (r.ok) location.href = '/'; else alert(r.error); });
const LIVE = ['direct', 'tour', 'verif', 'semaine', 'rapports', 'alertes', 'signalements', 'releves', 'livraisons', 'suivi'];
function liveRefresh() {
  if (document.hidden || !idle() || !LIVE.includes(tab) || location.hash.startsWith('#rapport-')) return;
  const y = window.scrollY, f = tabFn(); if (!f || !$('#v')) return; // on ne reconstruit plus tout l'écran : seul le contenu change, et seulement s'il a changé
  Promise.resolve(f()).then(() => window.scrollTo(0, y));
}
setInterval(() => { if (typeof shell === 'function' && $('#tabs')) liveRefresh(); }, 20000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && $('#tabs')) { refreshPending(); liveRefresh(); } });
window.addEventListener('focus', () => { if ($('#tabs')) { refreshPending(); liveRefresh(); } });
const fdate = (d) => { const [y, m, j] = d.split('-'); const dt = new Date(+y, +m - 1, +j); return dt.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }); };
const hm = (s) => (s || '').slice(11, 16);
function lightbox(src) {
  const el = document.createElement('div'); el.className = 'sheet';
  el.innerHTML = `<div><img src="${esc(src)}" alt="Photo"><button class="btn ghost">Fermer</button></div>`;
  el.onclick = (e) => { if (e.target === el || e.target.tagName === 'BUTTON') el.remove(); };
  document.body.appendChild(el);
}
function bindThumbs(root) { root.querySelectorAll('.thumbs img').forEach((i) => i.onclick = () => lightbox(i.src)); }

let ROLE = 'admin', skipPush = false;

// « voir comme » : bouton flottant du gérant, disponible sur tous les écrans
async function asPicker() {
  const r = await api('view_as_list'); if (!r.ok) return;
  const el = document.createElement('div'); el.style.cssText = 'position:fixed;inset:0;z-index:90;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;padding:20px';
  el.innerHTML = `<div class="card stack" style="max-width:380px;width:100%;max-height:85vh;overflow:auto;padding:20px"><h2 style="margin:0;text-align:center">👁️ Voir comme…</h2><div style="display:flex;gap:8px;justify-content:center"><button class="btn small" id="md0">👁️ Voir (lecture seule)</button><button class="btn ghost small" id="md1">✋ Agir à sa place</button></div><div style="display:flex;flex-wrap:wrap;gap:8px;justify-content:center">${r.users.map((u) => `<button class="btn small ${u.id === r.as ? '' : 'ghost'}" data-pick="${u.id}">${esc(u.name.split(' ')[0])}${r.users.filter((x) => x.name.split(' ')[0] === u.name.split(' ')[0]).length > 1 ? ' ' + esc((u.name.split(' ')[1] || '').slice(0, 1)) + '.' : ''}</button>`).join('')}</div><button class="btn ghost" id="asx">Annuler</button></div>`;
  document.body.appendChild(el);
  el.onclick = (e) => { if (e.target === el || e.target.id === 'asx') el.remove(); };
  let act = 0; const md = (v) => { act = v; el.querySelector('#md0').className = 'btn small' + (v ? ' ghost' : ''); el.querySelector('#md1').className = 'btn small' + (v ? '' : ' ghost'); el.querySelector('h2').textContent = v ? '✋ Agir comme…' : '👁️ Voir comme…'; }; el.querySelector('#md0').onclick = () => md(0); el.querySelector('#md1').onclick = () => md(1);
  el.querySelectorAll('[data-pick]').forEach((b) => b.onclick = async () => { const x = await api('view_as', { body: { id: +b.dataset.pick, act } }); if (x.ok) location.href = '/'; else alert(x.error); });
}
function asFab(show) {
  let f = document.getElementById('asfab');
  if (!show) { if (f) f.remove(); return; }
  if (f) return;
  f = document.createElement('button'); f.id = 'asfab'; f.textContent = '👁️'; f.setAttribute('aria-label', 'Voir comme un employé');
  f.style.cssText = 'position:fixed;right:14px;bottom:92px;z-index:80;width:46px;height:46px;border-radius:50%;border:1px solid var(--bd);background:var(--s2);color:#fff;font-size:22px;box-shadow:0 4px 14px rgba(0,0,0,.5);cursor:pointer';
  f.onclick = asPicker; document.body.appendChild(f);
}
async function boot() {
  const s = await api('state');
  if (!s.ok) { app.innerHTML = `<p class="err">${esc(s.error)}</p>`; return; }
  if (window.splashEnd) await splashEnd();
  SITES = s.sites;
  if (s.as) { await api('view_as_stop', { body: {} }); return boot(); } // la gestion est toujours ouverte avec le vrai compte
  if (!s.user) return login();
  ROLE = s.user.role;
  asFab(ROLE === 'admin');
  if (!['admin', 'manager'].includes(ROLE)) { app.innerHTML = `<div class="top"><img class="logo" src="assets/logo.svg"></div><h1>Réservé au <em>gérant</em></h1><p class="mut">Cette page est protégée.</p><a class="btn" href="/">Retour</a>`; return; }
  if (!skipPush && !(await pushReady())) return pushGate();
  window.addEventListener('hashchange', route);
  setInterval(refreshPending, 30000);
  await refreshPending(); route();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
}
async function enablePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return { ok: false, msg: 'Ce navigateur ne gère pas les notifications. Sur iPhone, ajoute d\'abord le site à l\'écran d\'accueil.' };
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') return { ok: false, msg: 'Notifications refusées. Autorise-les dans les réglages du navigateur pour ce site, puis réessaie.' };
  await navigator.serviceWorker.register('sw.js');
  const reg = await navigator.serviceWorker.ready;
  const k = await api('push_key');
  const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(k.key) }));
  const r = await api('push_sub', { body: sub.toJSON() });
  return r.ok ? { ok: true } : { ok: false, msg: r.error };
}
async function pushReady() {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || Notification.permission !== 'granted') return false;
    await navigator.serviceWorker.register('sw.js');
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (!sub) return false;
    const r = await api('push_sub', { body: sub.toJSON() });
    return !!r.ok;
  } catch (_) { return false; }
}
function pushGate() {
  const ios = /iphone|ipad/i.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  app.innerHTML = `<div class="enter"><img class="logo big" src="assets/logo.svg" alt="Pizza Mudio"><div class="eyebrow">${FLAME}<span>Accès responsable</span></div>
    <h1>Active les <em>notifications</em></h1>
    <p class="mut">${ROLE === 'manager' ? 'Pour vérifier les fins de service, tu dois recevoir une notification à chaque clôture.' : 'Tu recevras ici les alertes et les fins de service.'} Cette étape est obligatoire pour continuer.</p>
    ${ios && !standalone ? '<div class="banner"><b>iPhone :</b> ouvre ce site dans Safari, touche Partager puis « Sur l\'écran d\'accueil », ouvre l\'icône créée, puis reviens ici.</div>' : ''}
    <div class="err" id="er"></div><button class="btn full" id="pg" style="margin-top:14px">Activer les notifications</button>
    <button class="btn ghost full" id="pq" style="margin-top:10px">Quitter</button>${ROLE === 'admin' ? '<button class="btn ghost full" id="ps" style="margin-top:10px">Passer cette fois (gérant)</button>' : ''}</div>`;
  const ps = $('#ps'); if (ps) ps.onclick = () => { skipPush = true; boot(); };
  $('#pg').onclick = async () => { $('#er').textContent = ''; $('#pg').disabled = true; let r; try { r = await enablePush(); } catch (e) { r = { ok: false, msg: 'Impossible d\'activer : ' + e.message }; } $('#pg').disabled = false; if (r.ok) boot(); else $('#er').textContent = r.msg; };
  $('#pq').onclick = async () => { await api('logout', { body: {} }); boot(); };
}
function login() {
  asFab(false);
  app.innerHTML = `<div class="enter"><img class="logo big" src="assets/logo.svg"><div class="eyebrow">${FLAME}<span>Gestion</span></div><h1>Accès <em>gérant</em></h1>
    <form id="f" class="stack" style="margin-top:22px"><div><label>E-mail</label><input id="em" type="email" autocomplete="username" required></div>
    <div><label>Mot de passe</label><input id="pw" type="password" autocomplete="current-password" required></div>
    <label class="chk"><input type="checkbox" id="rm" checked> Rester connecté</label><label class="chk"><input type="checkbox" id="se" checked> Se souvenir de mon e-mail</label><div class="err" id="er"></div><button class="btn full">Se connecter</button></form></div>`;
  try { const m = localStorage.getItem('pm_email'); if (m) { $('#em').value = m; $('#pw').focus(); } } catch (e) {}
  $('#f').onsubmit = async (e) => { e.preventDefault(); const j = await api('login', { body: { email: $('#em').value, password: $('#pw').value, remember: $('#rm').checked ? 1 : 0 } }); try { if ($('#se').checked) localStorage.setItem('pm_email', $('#em').value.trim()); else localStorage.removeItem('pm_email'); } catch (e) {} if (!j.ok) { $('#er').textContent = j.error; return; } boot(); };
}
async function refreshPending() { const p = await api('pending'); if (p.ok) { pend = p; const t = $('#tabs'); if (t) renderTabs(); } }
function route() {
  const h = location.hash;
  if (h.startsWith('#rapport-')) { tab = 'rapports'; shell(() => reportDetail(+h.slice(9))); }
  else { if (h.startsWith('#verif')) { tab = 'verif'; VF = +h.slice(7) || 0; } else if (h === '#alertes' && ROLE === 'admin') tab = 'alertes'; else if (h === '#signalements') tab = 'signalements'; shell(); }
}
function renderTabs() {
  const T = ROLE === 'manager' ? [['tour', 'Tour de contrôle'], ['direct', 'En direct'], ['assistant', 'Assistant IA'], ['verif', 'Photos à vérifier', pend.verif], ['rapports', 'Rapports', pend.reports], ['semaine', 'Semaine'], ['planning', 'Planning'], ['fermes', 'Jours fermés'], ['releves', 'Relevés'], ['livraisons', 'Livraisons'], ['allergenes', 'Allergènes'], ['signalements', 'Signalements'], ['messages', 'Messages'], ['notifs', 'Notifications']] : [['tour', 'Tour de contrôle'], ['direct', 'En direct'], ['assistant', 'Assistant IA'], ['verif', 'Photos à vérifier', pend.verif], ['rapports', 'Rapports', pend.reports], ['alertes', 'Alertes', pend.alerts], ['taches', 'Tâches'], ['temps', 'Températures'], ['semaine', 'Semaine'], ['planning', 'Planning'], ['fermes', 'Jours fermés'], ['releves', 'Relevés'], ['livraisons', 'Livraisons'], ['prix', 'Prix'], ['inventaire', 'Inventaire'], ['allergenes', 'Allergènes'], ['signalements', 'Signalements'], ['messages', 'Messages'], ['corvees', 'Grand nettoyage'], ['suivi', 'Suivi'], ['historique', 'Historique'], ['export', 'Export PDF'], ['entretiens', 'Entretiens'], ['equipe', 'Employés'], ['reglages', 'Réglages']];
  if (!T.some((t) => t[0] === tab)) tab = 'tour';
  // 5 menus au lieu de ~20 onglets : rien n'est retiré, tout est regroupé
  const GR = [['Aujourd\'hui', ['tour', 'direct', 'alertes', 'verif']], ['Rapports', ['rapports', 'semaine', 'releves', 'livraisons', 'prix', 'inventaire', 'allergenes', 'signalements']], ['Équipe', ['planning', 'fermes', 'equipe', 'suivi', 'historique', 'entretiens']], ['Réglages', ['taches', 'temps', 'corvees', 'messages', 'export', 'reglages', 'notifs']], ['Assistant IA', ['assistant']]];
  const byK = Object.fromEntries(T.map((t) => [t[0], t]));
  // onglets qui se ressemblent regroupés en un seul, avec un petit sélecteur en haut (rien n'est retiré)
  const MG = [['Problèmes', ['alertes', 'signalements']], ['Tâches', ['taches', 'corvees']], ['Températures', ['temps', 'releves']], ['Réglages', ['reglages', 'notifs']]];
  const MA = MG.map(([l, ms]) => [l, ms.filter((k) => byK[k])]).filter((m) => m[1].length > 1), lead = {};
  MA.forEach(([l, ms]) => { ms.forEach((k) => lead[k] = ms[0]); byK[ms[0]] = [ms[0], l, ms.reduce((n, k) => n + (+T.find((t) => t[0] === k)[2] || 0), 0)]; });
  const G = GR.map(([l, ks]) => [l, ks.filter((k) => byK[k] && (!lead[k] || lead[k] === k)).map((k) => byK[k])]).filter((g) => g[1].length);
  const tk = lead[tab] || tab, cur = G.find((g) => g[1].some((t) => t[0] === tk)) || G[0];
  const SUB = { alertes: 'Alertes', signalements: 'Signalements', taches: 'Tâches du jour', corvees: 'Corvées', temps: 'Appareils', releves: 'Relevés', reglages: 'Réglages', notifs: 'Notifications' }, ms0 = (MA.find((m) => m[1].includes(tab)) || [])[1];
  if ($('#sw')) { $('#sw').innerHTML = ms0 ? `<div class="seg" style="margin:10px 0 4px">${ms0.map((k) => `<button data-sw="${k}" class="${tab === k ? 'on' : ''}">${SUB[k]}</button>`).join('')}</div>` : ''; $('#sw').querySelectorAll('[data-sw]').forEach((b) => b.onclick = () => { tab = b.dataset.sw; history.replaceState(null, '', location.pathname); shell(); }); }
  const badge = (n) => n ? `<span class="badge">${n}</span>` : '';
  $('#tabs').style.display = 'block';
  $('#tabs').innerHTML = `<div class="tabs">${G.map(([l, ts]) => `<button data-g="${esc(l)}" class="${cur[0] === l ? 'on' : ''}">${l}${badge(ts.reduce((n, t) => n + (+t[2] || 0), 0))}</button>`).join('')}</div>` +
    (cur[1].length > 1 ? `<div class="subtabs"><div class="sublbl">${esc(cur[0])} ›</div><div class="tabs">${cur[1].map(([k, l, n]) => `<button data-t="${k}" class="${tk === k ? 'on' : ''}">${l}${badge(n)}</button>`).join('')}</div></div>` : '');
  $('#tabs').querySelectorAll('[data-g]').forEach((b) => b.onclick = () => { const g = G.find((x) => x[0] === b.dataset.g); tab = g[1][0][0]; history.replaceState(null, '', location.pathname); shell(); });
  $('#tabs').querySelectorAll('[data-t]').forEach((b) => b.onclick = () => { if (lead[tab] !== b.dataset.t) tab = b.dataset.t; history.replaceState(null, '', location.pathname); shell(); });
}
function shell(custom) {
  app.innerHTML = `<div><div class="top"><img class="logo" src="assets/logo.svg" alt="Pizza Mudio"><div class="row"><a class="btn ghost small" href="/" style="white-space:nowrap">Mode service</a><button class="btn ghost small" id="lo">Quitter</button></div></div>
    <div class="eyebrow">${FLAME}<span>${ROLE === 'manager' ? 'Accès responsable' : 'Accès gérant'}</span></div><h1><em>${ROLE === 'manager' ? 'Vérification' : 'Gestion'}</em></h1><div class="tabs" id="tabs" style="margin-top:14px"></div><div id="sw"></div><div id="v"></div></div>`;
  $('#lo').onclick = async () => { await api('logout', { body: {} }); boot(); };
  renderTabs();
  if (custom) return custom();
  guardV();
  return tabFn()();
}
async function inventaire() {
  if (!window.__is) window.__is = '400'; if (!window.__ip) window.__ip = new Date().toISOString().slice(0, 7);
  const j = await api('inv_sheet', { q: { site: window.__is, period: window.__ip } });
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const eur = (x) => x == null ? '—' : x.toFixed(2).replace('.', ',') + ' €', fq = (x) => x == null ? '' : String(x).replace('.', ',');
  const rows = j.items, cats = CATS.map((c) => c[0]).filter((c) => rows.some((i) => (i.cat || 'autre') === c)), supsOf = (ct) => [...new Set(rows.filter((i) => (i.cat || 'autre') === ct).map((i) => i.supplier))];
  const val = (i, k) => i.qty != null && i[k] != null ? i.qty * i[k] : 0;
  const tot = (arr, k) => arr.reduce((a, i) => a + val(i, k), 0);
  const bd = 'border-bottom:1px solid rgba(255,255,255,.08);padding:9px 6px;vertical-align:middle';
  V().innerHTML = `<h2>Inventaire</h2>${siteChips(j.site, null, 'is')}
    <div class="card stack"><p class="mut" style="margin:0;font-size:13px">Les articles et les prix viennent du tableau « Prix » de <b>${esc(j.site_name)}</b> (chaque pizzeria a sa propre liste). Compte, écris la quantité (ex. 2,5) : c'est enregistré tout de suite.</p>
    <label class="mut" style="font-size:13px">Mois de l'inventaire <input type="month" id="im" value="${esc(j.period)}"></label>
    <div class="row" style="flex-wrap:wrap"><button class="btn small" id="iex">📥 Exporter (Excel)</button><button class="btn ghost small" id="ipr">🖨️ Imprimer / PDF</button><button class="btn ghost small" id="iac">📄 Pour le comptable</button><button class="btn small" id="iqo">📎 Fichier comptable (sans prix)</button><button class="btn ghost small" id="iav">💶 Avec valeurs</button><button class="btn ${j.locked ? 'ghost' : ''} small" id="ilk">${j.locked ? '🔓 Rouvrir' : '🔒 Clôturer l\'inventaire'}</button></div>${j.locked ? `<p style="margin:8px 0 0;font-size:13px">🔒 <b>Inventaire clôturé</b> le ${esc(j.locked)} : les chiffres sont figés. Le rapport du comptable reste disponible.</p>` : ''}</div>
    ${rows.length ? `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr class="mut" style="font-size:11px;text-transform:uppercase;letter-spacing:.06em;text-align:left"><th style="padding:6px">Article</th><th style="text-align:right;padding:6px">Unitaire TTC</th><th style="text-align:center;padding:6px">Quantité</th><th style="text-align:center;padding:6px">Entamé</th></tr></thead><tbody>${cats.map((ct) => catHead(ct, 4) + supsOf(ct).map((sp) => { const g = rows.filter((i) => (i.cat || 'autre') === ct && i.supplier === sp); return `<tr><td colspan="4" style="padding:12px 6px 4px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;font-size:12px;opacity:.7">${esc(sp)}</td></tr>` + g.map((i) => `<tr><td style="${bd}"><b>${esc(i.name)}</b>${i.ttc == null && i.ht != null ? '<br><small class="mut">HT ' + eur(i.ht) + ' (TVA ?)</small>' : ''}</td><td style="${bd};text-align:right;white-space:nowrap">${eur(i.ttc)}</td><td style="${bd};text-align:center"><input inputmode="decimal" style="width:72px;text-align:center" data-iq="1" data-s="${esc(i.supplier)}" data-k="${esc(i.nkey)}" data-n="${esc(i.name)}" value="${fq(i.qty)}" placeholder="0"></td><td style="${bd};text-align:center"><input type="checkbox" data-io="1" data-s="${esc(i.supplier)}" data-k="${esc(i.nkey)}" data-n="${esc(i.name)}" style="width:24px;height:24px"${i.opened ? ' checked' : ''}></td></tr>`).join(''); }).join('')).join('')}</tbody></table></div>` : '<div class="card mut">Aucun article pour cette pizzeria : le tableau « Prix » est vide. Les articles arrivent avec les factures lues par l\'IA.</div>'}`;
  V().querySelectorAll('[data-is]').forEach((b) => b.onclick = () => { window.__is = b.dataset.is; inventaire(); });
  $('#im').onchange = (e) => { if (e.target.value) { window.__ip = e.target.value; inventaire(); } };
  V().querySelectorAll('[data-iq]').forEach((inp) => { inp.onchange = async () => { const ck = V().querySelector('[data-io][data-s="' + inp.dataset.s.replace(/"/g, '\\"') + '"][data-k="' + inp.dataset.k.replace(/"/g, '\\"') + '"]'); const r = await api('inv_save', { body: { site: j.site, period: j.period, supplier: inp.dataset.s, nkey: inp.dataset.k, name: inp.dataset.n, qty: inp.value, opened: ck && ck.checked ? 1 : 0 } }); inp.style.outline = r.ok ? '1px solid var(--ok,#3c3)' : '2px solid var(--bad,#e33)'; setTimeout(() => inp.style.outline = '', 900); if (!r.ok) alert(r.error || 'Erreur'); }; });
  V().querySelectorAll('[data-io]').forEach((ck) => ck.onchange = async () => { const inp = V().querySelector('[data-iq][data-s="' + ck.dataset.s.replace(/"/g, '\\"') + '"][data-k="' + ck.dataset.k.replace(/"/g, '\\"') + '"]'); const it = rows.find((i) => i.supplier === ck.dataset.s && i.nkey === ck.dataset.k); if (it) it.opened = ck.checked ? 1 : 0; const r = await api('inv_save', { body: { site: j.site, period: j.period, supplier: ck.dataset.s, nkey: ck.dataset.k, name: ck.dataset.n, qty: inp ? inp.value : '', opened: ck.checked ? 1 : 0 } }); if (!r.ok) alert(r.error || 'Erreur'); });
  $('#iqo').onclick = async () => { try { const res = await fetch('api.php?a=inv_export&qo=1&site=' + j.site + '&period=' + j.period, { credentials: 'same-origin', headers: { 'X-EQ': '1' } }); if (!res.ok) throw 0; const bl = await res.blob(), name = 'inventaire-sans-prix-' + j.site + '-' + j.period + '.csv', file = new File([bl], name, { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = name; document.body.appendChild(a); a.click(); a.remove(); } catch (e) { alert('Fichier impossible pour le moment.'); } };
  $('#iex').onclick = async () => { try { const res = await fetch('api.php?a=inv_export&site=' + j.site + '&period=' + j.period, { credentials: 'same-origin', headers: { 'X-EQ': '1' } }); if (!res.ok) throw 0; const bl = await res.blob(), name = 'inventaire-' + j.site + '-' + j.period + '.csv', file = new File([bl], name, { type: 'text/csv' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], title: name }); return; } catch (e) { if (e && e.name === 'AbortError') return; } }
    const a = document.createElement('a'); a.href = URL.createObjectURL(bl); a.download = name; document.body.appendChild(a); a.click(); a.remove(); } catch (e) { alert('Export impossible pour le moment.'); } };
  $('#ipr').onclick = () => { window.open('api.php?a=inv_print&site=' + encodeURIComponent(j.site) + '&period=' + encodeURIComponent(j.period), '_blank'); };
  $('#iav').onclick = () => { window.open('api.php?a=inv_account&val=1&site=' + encodeURIComponent(j.site) + '&period=' + encodeURIComponent(j.period), '_blank'); };
  if (j.locked) V().querySelectorAll('[data-iq],[data-io]').forEach((x) => x.disabled = true);
  $('#ilk').onclick = async () => { if (!j.locked && !confirm('Clôturer l\'inventaire de ' + j.site_name + ' pour ' + j.period + ' ? Plus personne ne pourra modifier les quantités (tu pourras le rouvrir).')) return; const r = await api('inv_lock', { body: { site: j.site, period: j.period, lock: j.locked ? 0 : 1 } }); if (r && r.ok) inventaire(); else alert((r && r.error) || 'Pas enregistré.'); };
  $('#iac').onclick = () => { window.open('api.php?a=inv_account&site=' + encodeURIComponent(j.site) + '&period=' + encodeURIComponent(j.period), '_blank'); };
}
// ---------- registre des allergènes ----------
async function allergenes() {
  const j = await api('allergens');
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const A = j.allergens, nm = (k) => (A.find((a) => a.k === k) || { name: k }).name, ic = (k) => (A.find((a) => a.k === k) || { icon: '' }).icon;
  const cats = [...new Set(j.items.map((d) => d.cat || 'Sans rubrique'))];
  const form = (d) => `<div class="card stack" id="af"><label>${d ? 'Plat' : 'Plat(s) : un par ligne'}</label>${d ? `<input id="an" value="${esc(d.name)}">` : '<textarea id="an" rows="3" placeholder="Margherita&#10;Reine&#10;Tiramisu"></textarea>'}
    <label>Rubrique (ex. Pizzas, Desserts)</label><input id="ac" value="${esc(d ? d.cat : (window.__acat || ''))}">
    <label>Contient :</label><div style="display:flex;flex-wrap:wrap;gap:8px">${A.map((a) => `<label class="row" style="text-transform:none;letter-spacing:0;font-size:14px;color:#fff;gap:6px;background:rgba(255,255,255,.06);padding:6px 10px;border-radius:10px"><input type="checkbox" data-ak="${a.k}" style="width:20px;min-height:20px" ${d && d.allergens.includes(a.k) ? 'checked' : ''}> ${a.icon} ${esc(a.name)}</label>`).join('')}</div>
    <label>Remarque (facultatif, ex. « peut contenir des traces »)</label><input id="ano" value="${esc(d ? d.note : '')}">
    <div class="row"><button class="btn" id="asv">Enregistrer</button><button class="btn ghost" id="acx">Annuler</button></div></div>`;
  const body = j.items.length ? cats.map((c) => `<h3 style="margin:16px 0 6px">${esc(c)}</h3>` + j.items.filter((d) => (d.cat || 'Sans rubrique') === c).map((d) => `<div class="card" style="margin-bottom:8px"><div class="row" style="justify-content:space-between;gap:8px"><b>${esc(d.name)}</b>${j.can_edit ? `<span><button class="btn ghost small" data-ae="${d.id}">✏️</button> <button class="btn ghost small" data-ad="${d.id}">🗑️</button></span>` : ''}</div>
      <div style="margin-top:6px;font-size:14px">${d.allergens.length ? d.allergens.map((k) => ic(k) + ' ' + esc(nm(k))).join(' · ') : '<span class="mut">Aucun allergène déclaré</span>'}</div>${d.note ? `<div class="mut" style="font-size:12px;margin-top:4px">${esc(d.note)}</div>` : ''}</div>`).join('')).join('')
    : '<p class="mut">Aucun plat pour l\'instant.' + (j.can_edit ? ' Appuie sur « Ajouter » pour commencer.' : '') + '</p>';
  V().innerHTML = `<h2>Registre des allergènes</h2><div class="banner">Les 14 allergènes à déclaration obligatoire, plat par plat. À vérifier avec les fiches de tes fournisseurs avant d'imprimer : c'est toi qui es responsable de l'information donnée aux clients.</div>
    <div class="row" style="flex-wrap:wrap;margin:10px 0">${j.can_edit ? '<button class="btn small" id="aadd">➕ Ajouter</button>' : ''}<button class="btn ghost small" id="apr">🖨️ Imprimer / PDF</button></div><div id="aform"></div>${body}`;
  const show = (d) => { $('#aform').innerHTML = form(d); $('#acx').onclick = () => { $('#aform').innerHTML = ''; };
    $('#asv').onclick = async () => { const ks = [...V().querySelectorAll('[data-ak]')].filter((x) => x.checked).map((x) => x.dataset.ak); window.__acat = $('#ac').value;
      const r = await api('allergen_save', { body: { id: d ? d.id : 0, name: $('#an').value, cat: $('#ac').value, allergens: ks, note: $('#ano').value } }); if (!r.ok) { alert(r.error); return; } allergenes(); };
    $('#aform').scrollIntoView({ behavior: 'smooth' }); };
  if ($('#aadd')) $('#aadd').onclick = () => show(null);
  V().querySelectorAll('[data-ae]').forEach((b) => b.onclick = () => show(j.items.find((d) => d.id == b.dataset.ae)));
  V().querySelectorAll('[data-ad]').forEach((b) => b.onclick = async () => { const d = j.items.find((x) => x.id == b.dataset.ad); if (!confirm('Supprimer « ' + d.name + ' » du registre ?')) return; await api('allergen_del', { body: { id: d.id } }); allergenes(); });
  $('#apr').onclick = () => { window.open('api.php?a=allergens_print', '_blank'); };
}
// ---------- historique d'une personne (tâches + photos) ----------
async function historique(more) {
  if (!window.__hu) { const us = await api('users'); window.__hl = (us.users || []).filter((u) => u.role !== 'admin'); window.__hu = window.__hl[0] ? String(window.__hl[0].id) : ''; window.__hd = '40'; }
  if (!more) window.__ho = 0;
  const j = await api('user_history', { q: { uid: window.__hu, days: window.__hd, off: window.__ho } });
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const day = (d) => new Date(d.slice(0, 10) + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  let last = '', html = '';
  j.items.forEach((t) => { const d = t.at.slice(0, 10); if (d !== last) { last = d; html += `<h3 style="margin:14px 0 6px;text-transform:capitalize;color:var(--gold);font-size:14px">${esc(day(d))}</h3>`; }
    html += `<div class="card" style="padding:10px 12px;margin-bottom:6px"><div class="row" style="justify-content:space-between;gap:8px"><b style="font-size:14px">${esc(t.title)}</b><small class="mut">${esc(t.at.slice(11, 16))}</small></div>
      <small class="mut">${esc(j.sites[t.site] ? j.sites[t.site].name : t.site)} · ${t.svc === 'midi' ? 'midi' : 'soir'}${t.rv === 'ko' ? ' · ⚠️ photo refusée' : ''}</small>
      ${t.photos.length ? `<div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px">${t.photos.map((p) => p.ok ? `<a href="api.php?a=photo&f=${encodeURIComponent(p.f)}" target="_blank"><img src="api.php?a=photo&f=${encodeURIComponent(p.f)}" alt="Photo" loading="lazy" style="width:64px;height:64px;object-fit:cover;border-radius:8px"></a>` : '<small class="mut" style="padding:4px 6px;border:1px dashed var(--bd);border-radius:8px">photo supprimée</small>').join('')}</div>` : ''}</div>`; });
  const body = j.items.length ? html : '<p class="mut">Aucune tâche sur cette période.</p>';
  if (more) { $('#hl').insertAdjacentHTML('beforeend', html); } else {
    V().innerHTML = `<h2>Historique d'une personne</h2><div class="card stack"><div><label>Personne</label><select id="hs">${window.__hl.map((u) => `<option value="${u.id}" ${String(u.id) === window.__hu ? 'selected' : ''}>${esc(u.name)}</option>`).join('')}</select></div>
      <div><label>Période</label><select id="hp">${[['7', '7 derniers jours'], ['15', '15 derniers jours'], ['40', '40 derniers jours (photos gardées)']].map(([v, l]) => `<option value="${v}" ${window.__hd === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <small class="mut">Les photos sont gardées ${j.photo_days} jours : au-delà, la tâche reste dans la liste mais la photo est marquée « supprimée ».</small></div><div id="hl">${body}</div><div id="hm"></div>`;
    $('#hs').onchange = (e) => { window.__hu = e.target.value; historique(); }; $('#hp').onchange = (e) => { window.__hd = e.target.value; historique(); };
  }
  $('#hm').innerHTML = j.more ? '<button class="btn ghost full" id="hmb">Afficher la suite</button>' : '';
  if (j.more) $('#hmb').onclick = () => { window.__ho += 300; historique(true); };
}
function tabFn() { return ({ inventaire, direct, fermes, tour, assistant, verif, semaine, rapports, alertes, taches, temps, planning, releves, livraisons, prix, allergenes, historique, signalements, messages, corvees, suivi, export: exportPdf, entretiens, equipe, reglages, notifs })[tab]; }
// si le contenu à afficher est identique à celui déjà affiché, on ne touche à rien (plus de clignotement)
function guardV() {
  const el = $('#v'); if (!el || el.__g) return; el.__g = 1; const d = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML');
  Object.defineProperty(el, 'innerHTML', { configurable: true, get() { return d.get.call(el); }, set(v) { const sig = String(v).replace(/data-st="[^"]*"/g, ''); if (el.__last === sig && el.firstChild) return; el.__last = sig; d.set.call(el, v); } });
}
const V = () => $('#v');

// ---------- rapports ----------
async function rapports() {
  V().innerHTML = '<p class="mut">Chargement…</p>';
  const j = await api('reports');
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  if (!j.reports.length) { V().innerHTML = '<div class="banner">Aucun service pour l\'instant. Les rapports apparaîtront ici à chaque clôture.</div>'; return; }
  V().innerHTML = `<div class="stack">${j.reports.map((r) => `<button class="site" data-id="${r.id}" style="padding:16px 18px"><div class="row"><b style="font-size:17px" class="grow">${esc(SITES[r.site]?.name || r.site)} · ${r.svc === 'midi' ? 'midi' : 'soir'}</b>
    ${r.closed_at ? (r.reviewed == 1 ? '<span class="tag m">VÉRIFIÉ</span>' : '<span class="tag o">À VÉRIFIER</span>') : '<span class="tag y">EN COURS</span>'}</div>
    <span>${esc(fdate(r.day))}${r.closed_at ? ' · clôturé à ' + hm(r.closed_at) : ''}</span><br><span>${r.n} tâches · ${r.p} photos${r.closed_by ? ' · ' + esc(r.closed_by) : ''}</span></button>`).join('')}</div>`;
  V().querySelectorAll('.site').forEach((b) => b.onclick = () => { location.hash = 'rapport-' + b.dataset.id; });
}
async function reportDetail(id) {
  V().innerHTML = '<p class="mut">Chargement…</p>';
  const j = await api('report', { q: { id } });
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const s = j.service, by = {};
  j.checks.forEach((c) => (by[c.user_name] = by[c.user_name] || []).push(c));
  const photos = j.checks.reduce((a, c) => a + (c.photo ? c.photo.split(',').length : 0), 0);
  V().innerHTML = `<button class="btn ghost small" id="back">← Rapports</button>
    <div class="eyebrow" style="margin-top:14px">${FLAME}<span>Rapport de service</span></div>
    <h1 style="font-size:30px">${esc(SITES[s.site]?.name || s.site)} · <em>${s.svc === 'midi' ? 'midi' : 'soir'}</em></h1>
    <p class="mut" style="margin:6px 0">${esc(fdate(s.day))}${s.closed_at ? ' · clôturé à ' + hm(s.closed_at) : ' · non clôturé'}</p>
    <div class="row" style="flex-wrap:wrap"><span class="tag g">${j.checks.length} TÂCHE${j.checks.length > 1 ? "S" : ""} FAITE${j.checks.length > 1 ? "S" : ""}</span><span class="tag y">${photos} PHOTO${photos > 1 ? "S" : ""}</span></div>
    ${Object.entries(by).map(([n, cs]) => `<div class="person">${esc(n)}</div><div class="stack">${cs.map((c) => `<div class="card stack" style="padding:12px 14px"><div class="row"><b class="grow">${esc(c.task_title)}</b><span class="mut" style="font-size:13px">${hm(c.done_at)}</span></div>
      ${c.photo ? `<div class="thumbs">${c.photo.split(',').map((f) => `<img src="api.php?a=photo&f=${encodeURIComponent(f)}" alt="Photo ${esc(c.task_title)}" loading="lazy">`).join('')}</div>` : ''}${c.ai_note ? `<div class="banner" style="margin-top:6px;border-color:var(--gold)">🤖⚠️ À vérifier : ${esc(c.ai_note)}</div>` : ''}</div>`).join('')}</div>`).join('')}
    ${(j.finishers || []).length ? `<div class="banner" style="margin-top:14px"><b>Ont validé leur part :</b> ${j.finishers.map((f) => esc(f.name) + ' (' + hm(f.done_at) + ')').join(' · ')}</div>` : ''}
    ${j.temps.length ? `<h2>Températures du jour</h2><div class="stack">${j.temps.map((t) => `<div class="card row" style="padding:12px 14px"><b class="grow">${esc(t.equip_name)}</b><span class="tag ${t.ok == 1 ? 'g' : 'o'}">${t.val}°C</span><span style="font-size:13px;text-align:right;line-height:1.25"><b>${esc(t.user_name)}</b><br><span class="mut">${hm(t.created_at)}</span></span></div>${t.ok == 1 ? '' : `<div class="banner">Action : ${esc(t.action)}</div>`}`).join('')}</div>` : ''}
    ${s.reviewed == 1 && s.reviewed_by ? `<div class="banner" style="margin-top:20px">Vérifié par <b>${esc(s.reviewed_by)}</b>${s.reviewed_at ? ' à ' + hm(s.reviewed_at) : ''}</div>` : ''}
    ${s.closed_at && s.reviewed != 1 ? '<button class="btn full ok" id="rv" style="margin-top:20px">Marquer comme vérifié</button>' : ''}
    ${!s.closed_at ? '<button class="btn full ok" id="fc" style="margin-top:20px">✅ Clôturer et valider ce service</button><p class="mut" style="font-size:13px;margin:6px 2px 0">Le service n\'est pas clôturé (une tâche ou un relevé manque). Ce bouton le clôture et le marque comme vérifié.</p>' : ''}`;
  $('#back').onclick = () => { history.replaceState(null, '', location.pathname); shell(); };
  bindThumbs(V());
  const fc = $('#fc'); if (fc) fc.onclick = async () => { if (!confirm('Clôturer et valider ce service maintenant, même s\'il manque des tâches ?')) return; fc.disabled = true; const r = await api('service_force_close', { body: { id, review: 1 } }); if (!r.ok) { alert(r.error || 'Impossible.'); fc.disabled = false; return; } await refreshPending(); history.replaceState(null, '', location.pathname); shell(); };
  const rv = $('#rv'); if (rv) rv.onclick = async () => { await api('review', { body: { id } }); await refreshPending(); history.replaceState(null, '', location.pathname); shell(); };
}

// ---------- alertes ----------
async function alertes() {
  const j = await api('alerts');
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  if (!j.alerts.length) { V().innerHTML = '<div class="banner">Aucune alerte. Tout va bien ✓</div>'; return; }
  const seen = j.alerts.filter((a) => a.acked_at).length;
  V().innerHTML = `${seen ? `<button class="btn ghost small" id="clr" style="margin-bottom:12px">🧹 Effacer les ${seen} alerte${seen > 1 ? 's' : ''} déjà vue${seen > 1 ? 's' : ''}</button>` : ''}<div class="stack">${j.alerts.map((a) => `<div class="card stack ${a.acked_at ? '' : 'temp bad'}"><div class="row"><span class="tag ${a.kind === 'temp' || a.kind === 'derive' ? 'o' : 'y'}">${a.kind === 'temp' ? 'TEMPÉRATURE' : a.kind === 'inactif' ? 'INACTIVITÉ' : a.kind === 'derive' ? '📈 DÉRIVE' : a.kind === 'rapide' ? '⚡ TROP RAPIDE' : 'SERVICE'}</span><span class="mut grow" style="font-size:13px">${esc(SITES[a.site]?.name || a.site)} · ${esc(fdate(a.created_at.slice(0, 10)))} ${hm(a.created_at)}</span></div>
    <div>${esc(a.msg)}</div>${a.acked_at ? `<span class="mut" style="font-size:13px">Confirmée à ${hm(a.acked_at)}</span>` : `<button class="btn small" data-id="${a.id}">OK, pris en compte</button>`}<button class="btn ghost small" data-adel="${a.id}" style="align-self:flex-start">🗑 Supprimer cette alerte</button></div>`).join('')}</div>`;
  const clr = $('#clr'); if (clr) clr.onclick = async () => { if (confirm('Effacer toutes les alertes déjà confirmées ? Les alertes non confirmées restent.')) { await api('alerts_clear', { body: {} }); await refreshPending(); alertes(); } };
  V().querySelectorAll('button[data-adel]').forEach((b) => b.onclick = async () => { if (!confirm('Supprimer cette alerte ?')) return; await api('alert_del', { body: { id: +b.dataset.adel } }); await refreshPending(); alertes(); });
  V().querySelectorAll('button[data-id]').forEach((b) => b.onclick = async () => { await api('alert_ack', { body: { id: +b.dataset.id } }); await refreshPending(); alertes(); });
}

// ---------- tâches ----------
async function taches(edit) {
  const j = await api('tasks_admin');
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const list = j.tasks.filter((t) => t.site === tsite);
  const e = edit || { id: '', title: '', info: '', service: 'soir', photo_req: 0 };
  V().innerHTML = `<div class="row" style="margin-bottom:6px">${Object.entries(SITES).map(([k, s]) => `<button class="btn small ${tsite === k ? '' : 'ghost'} grow" data-s="${k}">${esc(s.name)}</button>`).join('')}</div>
    ${['midi', 'soir', 'both'].map((sv) => { const l = list.filter((t) => t.service === sv); return l.length ? `<h2>${SVCN[sv]}</h2><div class="stack">${l.map((t) => `<div class="card row" style="padding:8px 8px 8px 16px"><div class="grow"><b>${esc(t.title)}</b><br><small class="${t.photo_req > 0 ? '' : 'mut'}" style="${t.photo_req > 0 ? 'color:var(--gold)' : ''}">${t.photo_req == 3 ? '3 photos obligatoires' : t.photo_req == 2 ? '2 photos obligatoires' : t.photo_req == 1 ? 'Photo obligatoire' : 'Photo facultative'}</small></div>
      <button class="icon bare" data-up="${t.id}" aria-label="Monter">↑</button><button class="icon bare" data-dn="${t.id}" aria-label="Descendre">↓</button><button class="icon bare" data-ed="${t.id}" aria-label="Modifier">✎</button><button class="icon bare" data-del="${t.id}" aria-label="Retirer" style="color:var(--or)">✕</button></div>`).join('')}</div>` : ''; }).join('')}
    <h2>${e.id ? 'Modifier la tâche' : 'Nouvelle tâche'}</h2>
    <form id="tf" class="card stack"><div><label>Nom</label><input id="tt" value="${esc(e.title)}" placeholder="Ex. Dégraisser la hotte" required></div>
    <div><label>Service</label><select id="ts">${['soir', 'midi', 'both'].map((v) => `<option value="${v}" ${e.service === v ? 'selected' : ''}>${SVCN[v]}</option>`).join('')}</select></div>
    <div><label>Consignes (bouton ⓘ pour l'employé)</label><textarea id="ti" placeholder="Facultatif">${esc(e.info)}</textarea></div>
    <label class="row" style="text-transform:none;letter-spacing:0;font-size:15px;color:#fff"></label><div><label>Photos obligatoires</label><select id="tp"><option value="0" ${e.photo_req == 0 ? 'selected' : ''}>Facultative</option><option value="1" ${e.photo_req == 1 ? 'selected' : ''}>1 photo obligatoire</option><option value="2" ${e.photo_req == 2 ? 'selected' : ''}>2 photos obligatoires (angles différents)</option><option value="3" ${e.photo_req == 3 ? 'selected' : ''}>3 photos obligatoires</option></select></div><label class="row" style="text-transform:none;letter-spacing:0;font-size:14px;color:#fff;gap:8px"><input type="checkbox" id="tn" ${e.none_ok == 1 ? 'checked' : ''}> Bouton « Rien à relever » (valide sans photo)</label>
    <div class="err" id="er"></div><div class="row"><button class="btn grow">${e.id ? 'Enregistrer' : 'Ajouter'}</button>${e.id ? '<button type="button" class="btn ghost" id="cx">Annuler</button>' : ''}</div></form>
    <p class="mut" style="font-size:13px">Retirer une tâche ne supprime pas les anciens rapports.</p>`;
  V().querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { tsite = b.dataset.s; taches(); });
  const act = (sel, fn) => V().querySelectorAll(sel).forEach((b) => b.onclick = () => fn(+b.dataset[Object.keys(b.dataset)[0]]));
  act('[data-up]', async (id) => { await api('task_move', { body: { id, dir: 'up' } }); taches(); });
  act('[data-dn]', async (id) => { await api('task_move', { body: { id, dir: 'down' } }); taches(); });
  act('[data-ed]', (id) => { taches(j.tasks.find((t) => +t.id === id)); window.scrollTo(0, document.body.scrollHeight); });
  act('[data-del]', async (id) => { if (confirm('Retirer cette tâche pour les prochains services ?')) { await api('task_del', { body: { id } }); taches(); } });
  const cx = $('#cx'); if (cx) cx.onclick = () => taches();
  $('#tf').onsubmit = async (ev) => {
    ev.preventDefault();
    const r = await api('task_save', { body: { id: e.id, site: tsite, service: $('#ts').value, title: $('#tt').value, info: $('#ti').value, photo_req: +$('#tp').value, none_ok: $('#tn') && $('#tn').checked ? 1 : 0 } });
    if (!r.ok) { $('#er').textContent = r.error; return; } taches();
  };
}

// ---------- températures ----------
async function temps(edit) {
  const [j, h] = await Promise.all([api('equips_admin'), api('temps_hist')]);
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const e = edit || { id: '', name: '', tmin: '', tmax: '' };
  V().innerHTML = `<div class="row" style="margin-bottom:6px">${Object.entries(SITES).map(([k, s]) => `<button class="btn small ${tsite === k ? '' : 'ghost'} grow" data-s="${k}">${esc(s.name)}</button>`).join('')}</div>
    <h2>Appareils à relever</h2><div class="stack">${j.equips.filter((q) => q.site === tsite).map((q) => `<div class="card row" style="padding:8px 8px 8px 16px"><div class="grow"><b>${esc(q.name)}</b><br><small class="mut">${q.tmin}° à ${q.tmax}°C</small></div><button class="icon bare" data-ed="${q.id}">✎</button><button class="icon bare" data-del="${q.id}" style="color:var(--or)">✕</button></div>`).join('')}</div>
    <h2>${e.id ? 'Modifier' : 'Ajouter un appareil'}</h2><form id="ef" class="card stack"><div><label>Nom</label><input id="en" value="${esc(e.name)}" required></div>
    <div class="row"><div class="grow"><label>Min °C</label><input id="e1" inputmode="decimal" value="${esc(e.tmin)}" required></div><div class="grow"><label>Max °C</label><input id="e2" inputmode="decimal" value="${esc(e.tmax)}" required></div></div>
    <div class="err" id="er"></div><div class="row"><button class="btn grow">${e.id ? 'Enregistrer' : 'Ajouter'}</button>${e.id ? '<button type="button" class="btn ghost" id="cx">Annuler</button>' : ''}</div></form>
    <h2>Derniers relevés</h2><div class="stack">${(h.temps || []).slice(0, 40).map((t) => `<div class="card row" style="padding:10px 14px"><div class="grow"><b>${esc(t.equip_name)}</b> <small class="mut">${esc(SITES[t.site]?.name || '')}</small><br><small class="mut">${esc(t.day)} ${hm(t.created_at)} · ${esc(t.user_name)}</small></div><span class="tag ${t.ok == 1 ? 'g' : 'o'}">${t.val}°C</span></div>`).join('') || '<div class="banner">Aucun relevé.</div>'}</div>`;
  V().querySelectorAll('[data-s]').forEach((b) => b.onclick = () => { tsite = b.dataset.s; temps(); });
  V().querySelectorAll('[data-ed]').forEach((b) => b.onclick = () => temps(j.equips.find((q) => q.id == b.dataset.ed)));
  V().querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => { if (confirm('Retirer cet appareil ?')) { await api('equip_del', { body: { id: +b.dataset.del } }); temps(); } });
  const cx = $('#cx'); if (cx) cx.onclick = () => temps();
  $('#ef').onsubmit = async (ev) => { ev.preventDefault(); const r = await api('equip_save', { body: { id: e.id, site: tsite, name: $('#en').value, tmin: $('#e1').value, tmax: $('#e2').value } }); if (!r.ok) { $('#er').textContent = r.error; return; } temps(); };
}

// ---------- planning ----------
const DN = { 1: 'Lundi', 2: 'Mardi', 3: 'Mercredi', 4: 'Jeudi', 5: 'Vendredi', 6: 'Samedi' };
const hfr = (t) => t.replace(':', 'h');
const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
const dur = (m) => Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0');
const recent = (ts) => ts && Date.now() - new Date(ts.replace(' ', 'T')).getTime() < 48 * 3600000;
// une carte par personne : jours de la semaine, horaires midi / soir, total en dessous
function planCards(j, o = {}) {
  const days = Object.keys(DN);
  const by = new Map();
  j.shifts.forEach((x) => { const k = x.user_id ? 'u' + x.user_id : 'n' + x.name; if (!by.has(k)) by.set(k, { key: k, name: x.name, me: x.user_id === j.me && !!x.user_id, shifts: [] }); by.get(k).shifts.push(x); });
  let people = [...by.values()].sort((a, b) => (b.me - a.me) || a.name.localeCompare(b.name, 'fr'));
  if (o.mine) people = people.filter((p) => p.me);
  if (o.who) { people = people.filter((p) => p.key === o.who); if (!people.length) return '<div class="banner">Aucun horaire enregistré pour cette personne.</div>'; }
  const multi = false;
  if (!people.length) return '<div class="banner">Aucun horaire enregistré pour le moment.</div>';
  return people.map((p) => {
    const tot = p.shifts.reduce((a, x) => a + Math.max(0, mins(x.t_to) - mins(x.t_from)), 0);
    return `<div class="card stack" style="padding:12px 14px;${p.me ? 'border-color:var(--or)' : ''}">
      <div class="row"><b class="grow" style="font-size:17px">${esc(p.name)}</b>${ROLE === 'admin' && /^u\d+$/.test(p.key) && !p.me ? `<button class="btn ghost small" data-as="${p.key.slice(1)}">👁️ Voir comme</button>` : ''}${p.me ? '<span class="tag o">MOI</span>' : ''}</div>
      ${days.map((d) => {
        const l = p.shifts.filter((x) => String(x.day) === d).sort((a, b) => a.t_from.localeCompare(b.t_from));
        return `<div class="row" style="gap:8px;align-items:flex-start;padding:4px 0;border-top:1px solid var(--bd);${+d === j.today ? 'background:rgba(255,255,255,.05)' : ''}"><span style="min-width:84px;font-weight:800;color:${l.length ? '#fff' : 'var(--mut)'}">${esc(DN[d])}</span>
        <div class="grow" style="display:flex;flex-wrap:wrap;gap:6px">${l.map((x) => {
          const inner = `<b>${x.t_from < '16:00' ? 'Midi' : 'Soir'}</b> ${esc(hfr(x.t_from))} – ${esc(hfr(x.t_to))}${multi ? ` <small class="mut">${esc(x.site.toUpperCase())}</small>` : ''}${recent(x.changed_at) ? ' <span class="tag o">MODIFIÉ</span>' : ''}${x.note ? ` <small class="mut">· ${esc(x.note)}</small>` : ''}`;
          const cs = 'border:1px solid var(--bd);border-radius:10px;padding:5px 9px;font-size:14px;background:var(--s1);color:#fff';
          return o.edit ? `<button type="button" data-ed="${x.id}" style="${cs};text-align:left">${inner}</button>` : `<span style="${cs}">${inner}</span>`;
        }).join('') || '<span class="mut" style="font-size:14px">Repos</span>'}</div></div>`;
      }).join('')}
      <div class="row" style="border-top:2px solid var(--bd);padding-top:8px"><b class="grow">Total de la semaine</b><b style="font-size:20px;color:var(--or)">${esc(dur(tot))}</b></div></div>`;
  }).join('');
}
async function planning(edit) {
  const j = await api('planning');
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const peopleOpts = (uid, name) => `<option value="">Choisir…</option>${j.people.map((p) => `<option value="${p.id}" ${String(uid) === String(p.id) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}<option value="x" ${!uid && name ? 'selected' : ''}>Autre personne (écrire le nom)</option>`;
  const form = edit
    ? `<h2>Modifier l'horaire</h2><form id="sf2" class="card stack">
      <div><label>Jour</label><select id="sd">${Object.entries(DN).map(([d, n]) => `<option value="${d}" ${String(edit.day) === d ? 'selected' : ''}>${n}</option>`).join('')}</select></div>
      <div><label>Personne</label><select id="su">${peopleOpts(edit.user_id, edit.name)}</select></div>
      <div id="snw" style="${!edit.user_id && edit.name ? '' : 'display:none'}"><label>Nom</label><input id="sn" value="${esc(!edit.user_id ? edit.name : '')}"></div>
      <div class="row"><div class="grow"><label>Arrivée</label><input id="sa" type="time" value="${esc(edit.t_from)}" required></div><div class="grow"><label>Fin de service</label><input id="sb" type="time" value="${esc(edit.t_to)}" required></div></div>
      <div><label>À partir du (facultatif)</label><input id="sfrom" type="date" min="${new Date(Date.now() + 864e5).toISOString().slice(0, 10)}"><small class="mut">Vide = tout de suite. Sinon le changement est mis en attente et s'applique ce jour-là ; le planning actuel reste en place d'ici là.</small></div>
      <div><label>Note (facultatif)</label><input id="sno" value="${esc(edit.note || '')}"></div>
      <div class="err" id="er"></div><div class="row"><button class="btn grow">Enregistrer</button><button type="button" class="btn ghost" id="cx">Annuler</button></div>
      <button type="button" class="btn ghost" id="dl" style="color:var(--or)">Supprimer cet horaire</button></form>`
    : `<h2>Ajouter des horaires</h2><form id="sf2" class="card stack">
      <div><label>Personne</label><select id="su">${peopleOpts('', '')}</select></div>
      <div id="snw" style="display:none"><label>Nom</label><input id="sn" placeholder="Ex. Extra, remplaçant…"></div>
      <div><label>Jours (touche pour choisir)</label><div class="tabs" id="sdays" style="padding:0">${Object.entries(DN).map(([d, n]) => `<button type="button" data-d="${d}">${n}</button>`).join('')}</div></div>
      <label class="row" style="text-transform:none;letter-spacing:0;font-size:15px;color:#fff"><input id="mc" type="checkbox" checked style="width:24px;min-height:24px"> Midi</label>
      <div class="row"><div class="grow"><label>Arrivée</label><input id="ma" type="time" value="10:30"></div><div class="grow"><label>Fin de service</label><input id="mb" type="time" value="13:30"></div></div>
      <label class="row" style="text-transform:none;letter-spacing:0;font-size:15px;color:#fff"><input id="ec" type="checkbox" checked style="width:24px;min-height:24px"> Soir</label>
      <div class="row"><div class="grow"><label>Arrivée</label><input id="ea" type="time" value="17:30"></div><div class="grow"><label>Fin de service</label><input id="eb" type="time" value="21:45"></div></div>
      <div><label>À partir du (facultatif)</label><input id="sfrom" type="date" min="${new Date(Date.now() + 864e5).toISOString().slice(0, 10)}"><small class="mut">Vide = tout de suite. Sinon le changement est mis en attente et s'applique ce jour-là ; le planning actuel reste en place d'ici là.</small></div>
      <div><label>Note (facultatif)</label><input id="sno" placeholder="Ex. ouverture, livraison…"></div>
      <div class="err" id="er"></div><button class="btn">Ajouter au planning</button></form>`;
  const names = new Map(j.people.map((p) => ['u' + p.id, p.name]));
  j.shifts.forEach((x) => { const k = x.user_id ? 'u' + x.user_id : 'n' + x.name; if (!names.has(k)) names.set(k, x.name); });
  const list = [...names.entries()].sort((a, b) => a[1].localeCompare(b[1], 'fr'));
  if (PW && !names.has(PW)) PW = '';
  const fn = (n) => n.split(' ')[0], dupf = new Set(list.map(([, n]) => fn(n)).filter((f, i, a) => a.indexOf(f) !== i));
  const lbl = (n) => dupf.has(fn(n)) ? fn(n) + ' ' + (n.split(' ')[1] || '').slice(0, 1).toUpperCase() + '.' : fn(n);
  V().innerHTML = `<p class="mut" style="font-size:13px;margin:0 0 8px">Planning fixe, du lundi au samedi : il s'applique toutes les semaines. Touche un horaire pour le modifier ou le supprimer. La personne concernée reçoit une notification à chaque changement.</p>
    <div><label>Choisis un employé</label><div style="display:flex;flex-wrap:wrap;gap:8px;margin-top:6px">${list.map(([k, n]) => `<button type="button" class="btn small ${PW === k ? '' : 'ghost'}" data-pw="${esc(k)}">${esc(lbl(n))}</button>`).join('')}</div></div>
    <div class="stack" style="margin-top:12px">${PW ? planCards(j, { edit: true, who: PW }) : '<div class="banner">Touche le prénom d\'un employé pour voir et modifier son planning.</div>'}</div>${(j.pending || []).length ? `<h2>Changements programmés</h2><div class="stack">${j.pending.map((c) => `<div class="card row" style="gap:8px"><span class="grow"><b>${esc(fdate(c.from_date))}</b> · ${esc(c.summary)}<br><small class="mut">demandé par ${esc(c.by_name || '')}</small></span><button type="button" class="btn ghost small" data-pc="${c.id}">Annuler</button></div>`).join('')}</div>` : ''}${form}`;
  V().querySelectorAll('[data-pc]').forEach((b) => b.onclick = async () => { if (confirm('Annuler ce changement programmé ?')) { await api('shift_pending_cancel', { body: { id: +b.dataset.pc } }); planning(); } });
  V().querySelectorAll('[data-pw]').forEach((b) => b.onclick = () => { PW = PW === b.dataset.pw ? '' : b.dataset.pw; planning(); });
  V().querySelectorAll('[data-ed]').forEach((b) => b.onclick = () => { planning(j.shifts.find((x) => +x.id === +b.dataset.ed)); setTimeout(() => $('#sf2').scrollIntoView({ behavior: 'smooth' }), 50); });
  $('#su').onchange = () => { $('#snw').style.display = $('#su').value === 'x' ? '' : 'none'; };
  const who = () => { const u = $('#su').value; return { user_id: u && u !== 'x' ? +u : 0, name: u === 'x' ? $('#sn').value : '' }; };
  if (edit) {
    $('#cx').onclick = () => planning();
    $('#dl').onclick = async () => { if (confirm('Supprimer cet horaire du planning ?')) { await api('shift_del', { body: { id: +edit.id, from_date: $('#sfrom').value } }); planning(); } };
    $('#sf2').onsubmit = async (ev) => {
      ev.preventDefault();
      const r = await api('shift_save', { body: { id: edit.id, site: Object.keys(j.sites)[0], day: $('#sd').value, from: $('#sa').value, to: $('#sb').value, note: $('#sno').value, from_date: $('#sfrom').value, ...who() } });
      if (!r.ok) { $('#er').textContent = r.error; return; } planning();
    };
  } else {
    $('#sdays').querySelectorAll('button').forEach((b) => b.onclick = () => b.classList.toggle('on'));
    $('#sf2').onsubmit = async (ev) => {
      ev.preventDefault(); $('#er').textContent = '';
      const ds = [...$('#sdays').querySelectorAll('button.on')].map((b) => b.dataset.d);
      if (!ds.length) { $('#er').textContent = 'Choisis au moins un jour.'; return; }
      const sl = []; if ($('#mc').checked) sl.push([$('#ma').value, $('#mb').value]); if ($('#ec').checked) sl.push([$('#ea').value, $('#eb').value]);
      if (!sl.length) { $('#er').textContent = 'Coche Midi et/ou Soir.'; return; }
      for (const d of ds) for (const [f, t] of sl) {
        const r = await api('shift_save', { body: { id: '', site: Object.keys(j.sites)[0], day: d, from: f, to: t, note: $('#sno').value, from_date: $('#sfrom').value, quiet: 1, ...who() } });
        if (!r.ok) { $('#er').textContent = r.error; return; }
      }
      if (who().user_id && !$('#sfrom').value) await api('shift_notify', { body: { user_ids: [who().user_id] } });
      planning();
    };
  }
}

// ---------- messages à l'équipe / consignes ----------
async function messages() {
  const j = await api('notices_list');
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const live = (n) => n.show_banner == 1 && n.active == 1 && (!n.expires_at || n.expires_at > j.now);
  V().innerHTML = `<h2>Écrire à l'équipe</h2><form id="mf" class="card stack">
    <div><label>Message</label><textarea id="mb" maxlength="600" placeholder="Ex. Livraison demain à 10h, venez 15 min plus tôt." required></textarea></div>
    <div><label>Pour</label><select id="mu"><option value="">Toute l'équipe</option>${j.people.map((p) => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></div>
    <label class="row" style="text-transform:none;letter-spacing:0;font-size:15px;color:#fff"><input id="mp" type="checkbox" checked style="width:24px;min-height:24px"> Envoyer une notification</label>
    <label class="row" style="text-transform:none;letter-spacing:0;font-size:15px;color:#fff"><input id="mc" type="checkbox" checked style="width:24px;min-height:24px"> Afficher en haut de l'appli (consigne)</label>
    <div id="mdw"><label>Consigne affichée</label><select id="md"><option value="day">Aujourd'hui seulement</option><option value="week">7 jours</option><option value="none">Jusqu'à ce que je la retire</option></select></div>
    <div class="err" id="er"></div><button class="btn">Envoyer</button></form>
    <h2>Messages récents</h2><div class="stack">${j.items.map((n) => `<div class="card stack" style="padding:12px 14px"><div class="row" style="flex-wrap:wrap;gap:6px"><b class="grow">${esc(n.target)}</b>${n.pushed == 1 ? '<span class="tag m">NOTIF</span>' : ''}${live(n) ? '<span class="tag g">AFFICHÉE</span>' : n.show_banner == 1 ? '<span class="tag m">CONSIGNE TERMINÉE</span>' : ''}</div>
      <div style="white-space:pre-wrap">${esc(n.body)}</div><small class="mut">${esc(fdate(n.created_at.slice(0, 10)))} ${hm(n.created_at)} · ${esc(n.created_by)}</small>
      ${n.unread && n.active == 1 ? (n.unread.length ? `<div style="font-size:14px;color:var(--gold)">👀 Pas encore lu par : <b>${n.unread.map(esc).join(', ')}</b></div>` : '<div style="font-size:14px;color:var(--ok)">✓ Lu par tout le monde</div>') : ''}
      ${live(n) ? `<button class="btn ghost small" data-rm="${n.id}" style="align-self:flex-start">Retirer la consigne</button>` : ''}</div>`).join('') || '<div class="banner">Aucun message pour le moment.</div>'}</div>`;
  $('#mc').onchange = () => { $('#mdw').style.display = $('#mc').checked ? '' : 'none'; };
  V().querySelectorAll('[data-rm]').forEach((b) => b.onclick = async () => { await api('notice_del', { body: { id: +b.dataset.rm } }); messages(); });
  $('#mf').onsubmit = async (ev) => {
    ev.preventDefault(); $('#er').textContent = '';
    const r = await api('notice_send', { body: { body: $('#mb').value, user_id: +$('#mu').value || 0, push: $('#mp').checked, banner: $('#mc').checked, duration: $('#md').value } });
    if (!r.ok) { $('#er').textContent = r.error; return; } messages();
  };
}

// ---------- relevés de températures (qui les a faits) ----------
let RDAY = '';
async function releves() {
  const j = await api('temps_log', { q: RDAY ? { day: RDAY } : {} });
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  RDAY = j.day;
  const shift = (n) => { const d = new Date(j.day + 'T12:00:00'); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); };
  const lab = new Date(j.day + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' });
  V().innerHTML = `<div class="row"><button class="btn ghost small" id="rp" aria-label="Jour précédent">‹</button><b class="grow" style="text-align:center;text-transform:capitalize">${esc(lab)}</b><button class="btn ghost small" id="rn" aria-label="Jour suivant" ${j.day >= j.today ? 'disabled' : ''}>›</button></div>
    ${Object.entries(j.sites).map(([k, s]) => { const l = j.items.filter((x) => x.site === k); return `<h2>${esc(s.name)}</h2><div class="stack">${l.map((t) => `<div class="card stack" style="padding:10px 14px"><div class="row"><b class="grow">${esc(t.equip_name)}</b><span class="tag ${t.ok == 1 ? 'g' : 'o'}">${t.val}°C</span></div>
      <small class="mut">Limites ${t.tmin} à ${t.tmax} °C</small><div>👤 Relevé par <b>${esc(t.user_name)}</b> à ${hm(t.created_at)}</div>${t.ok == 1 ? '' : `<div class="banner" style="border-color:var(--bad)">Hors limites. Action : ${esc(t.action || '—')}</div>`}</div>`).join('') || '<div class="banner">Aucun relevé ce jour-là.</div>'}</div>`; }).join('')}`;
  $('#rp').onclick = () => { RDAY = shift(-1); releves(); }; $('#rn').onclick = () => { RDAY = shift(1); releves(); };
}

// ---------- signalements : matériel à réparer et incidents ----------
let SGALL = false;
async function signalements() {
  const j = await api('report_list', { q: SGALL ? { status: 'all' } : {} });
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const ST = { open: ['À TRAITER', 'o'], doing: ['EN COURS', 'y'], done: ['RÉGLÉ', 'g'] };
  V().innerHTML = `<div class="seg" style="margin-bottom:12px"><button data-f="0" class="${SGALL ? '' : 'on'}">À traiter</button><button data-f="1" class="${SGALL ? 'on' : ''}">Tout l'historique</button></div>
    <div class="stack">${j.items.map((r) => `<div class="card stack" style="padding:12px 14px"><div class="row" style="flex-wrap:wrap;gap:6px"><b class="grow">${r.kind === 'panne' ? '🛠' : '⚠️'} ${esc(r.cat || (r.kind === 'panne' ? 'Matériel' : 'Incident'))}</b><span class="tag m">${esc(j.sites[r.site]?.name || r.site)}</span><span class="tag ${ST[r.status][1]}">${ST[r.status][0]}</span></div>
      <div style="white-space:pre-wrap">${esc(r.body)}</div>
      ${r.photo ? `<div class="thumbs">${r.photo.split(',').map((f) => `<img src="api.php?a=photo&f=${encodeURIComponent(f)}" alt="Photo du signalement" loading="lazy">`).join('')}</div>` : ''}
      <small class="mut">${esc(fdate(r.created_at.slice(0, 10)))} ${hm(r.created_at)} · ${esc(r.user_name)}${r.status === 'done' ? ' · réglé par ' + esc(r.resolved_by || '') : ''}</small>
      ${r.note ? `<div class="mut" style="font-size:14px">📝 ${esc(r.note)}</div>` : ''}
      <input data-note="${r.id}" placeholder="Note (facultatif) : réparateur appelé, pièce commandée…" value="${esc(r.note || '')}">
      <div class="row" style="flex-wrap:wrap">${['open', 'doing', 'done'].filter((x) => x !== r.status).map((x) => `<button class="btn ghost small" data-st="${x}" data-id="${r.id}">${x === 'open' ? 'Rouvrir' : x === 'doing' ? 'En cours' : 'Réglé ✓'}</button>`).join('')}</div></div>`).join('') || '<div class="banner">Rien à traiter pour le moment 👌</div>'}</div>`;
  V().querySelectorAll('[data-f]').forEach((b) => b.onclick = () => { SGALL = b.dataset.f === '1'; signalements(); });
  V().querySelectorAll('[data-st]').forEach((b) => b.onclick = async () => { const note = V().querySelector(`[data-note="${b.dataset.id}"]`).value; await api('report_update', { body: { id: +b.dataset.id, status: b.dataset.st, note } }); signalements(); });
}

// ---------- corvées périodiques ----------
let CVE = null;
async function corvees(edit) {
  const j = await api('chores_list');
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const e = edit || { id: '', site: Object.keys(j.sites)[0], title: '', info: '', service: 'soir', photo_req: 0, every_days: 14 };
  const dd = (d) => d ? new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }) : '—';
  V().innerHTML = `<div class="banner">🔁 Tâches qui reviennent toutes les 2 semaines (ou plus). Un jour est tiré au hasard <b>du lundi au jeudi</b>. L'équipe est prévenue <b>la veille à partir de 17h</b>, et la tâche apparaît dans la liste du service ce jour-là.</div>
    <div class="stack" style="margin-top:12px">${j.items.map((c) => `<div class="card stack" style="padding:12px 14px"><div class="row"><b class="grow">${esc(c.title)}</b><span class="tag m">${esc(j.sites[c.site]?.name || c.site)}</span></div>
      ${c.user_id ? `<small style="color:var(--gold)">👤 Toujours pour ${esc((j.users.find((x) => +x.id === +c.user_id) || { name: '?' }).name)}</small><br>` : ''}<small class="mut">${c.weekday ? 'Chaque ' + ['', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'][c.weekday] : 'Tous les ' + c.every_days + ' jours (jour au hasard du lundi au jeudi)'} · service du ${c.service === 'midi' ? 'midi' : 'soir'} · ${c.photo_req == 2 ? '2 photos' : c.photo_req == 1 ? '1 photo' : 'photo facultative'}</small>
      <div>Prochaine fois : <b style="color:var(--gold);text-transform:capitalize">${esc(dd(c.next_day))}</b>${c.last_done ? `<br><small class="mut">Dernière fois : ${esc(dd(c.last_done))}</small>` : ''}</div>
      <div class="row" style="flex-wrap:wrap"><button class="btn ghost small" data-rr="${c.id}">🎲 Retirer un jour</button><button class="btn ghost small" data-ed="${c.id}">Modifier</button><button class="btn ghost small" data-del="${c.id}" style="color:var(--or)">Supprimer</button></div></div>`).join('') || '<div class="banner">Aucune tâche de grand nettoyage pour le moment.</div>'}</div>
    <h2>${e.id ? 'Modifier' : 'Nouvelle tâche de grand nettoyage'}</h2><form id="cf" class="card stack">
      <div><label>Pizzeria</label><select id="cs">${Object.entries(j.sites).map(([k, v]) => `<option value="${k}" ${e.site === k ? 'selected' : ''}>${esc(v.name)}</option>`).join('')}</select></div>
      <div><label>Nom</label><input id="ct" value="${esc(e.title)}" placeholder="Ex. Déplacer la saladette et nettoyer derrière" required></div>
      <div><label>Consignes (facultatif)</label><textarea id="ci">${esc(e.info || '')}</textarea></div>
      <div class="row"><div class="grow"><label>Service</label><select id="cv"><option value="both" ${e.service === 'both' ? 'selected' : ''}>Midi ou soir (au choix)</option><option value="soir" ${e.service === 'soir' ? 'selected' : ''}>Soir</option><option value="midi" ${e.service === 'midi' ? 'selected' : ''}>Midi</option></select></div><div class="grow"><label>Jour</label><select id="cw"><option value="0">Au hasard (lun. à jeu.)</option>${['lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'].map((d, i) => `<option value="${i + 1}" ${+e.weekday === i + 1 ? 'selected' : ''}>Chaque ${d}</option>`).join('')}</select></div></div>
      <div><label>Rythme si jour au hasard : tous les (jours)</label><input id="ce" type="number" min="7" max="90" value="${e.every_days}"></div>
      <div><label>Photos obligatoires</label><select id="cp"><option value="0" ${e.photo_req == 0 ? 'selected' : ''}>Facultative</option><option value="1" ${e.photo_req == 1 ? 'selected' : ''}>1 photo</option><option value="2" ${e.photo_req == 2 ? 'selected' : ''}>2 photos (angles différents)</option></select></div>
      <div><label>Toujours pour (facultatif)</label><select id="cu"><option value="">Personne en particulier (réparti entre l'équipe)</option>${j.users.map((x) => `<option value="${x.id}" ${+e.user_id === +x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select><small class="mut">Si tu choisis quelqu'un, la tâche est toujours pour lui, quel que soit le jour tiré.</small></div>
      <div class="err" id="er"></div><div class="row"><button class="btn grow">${e.id ? 'Enregistrer' : 'Ajouter'}</button>${e.id ? '<button type="button" class="btn ghost" id="cx">Annuler</button>' : ''}</div></form>`;
  const cx = $('#cx'); if (cx) cx.onclick = () => corvees();
  V().querySelectorAll('[data-rr]').forEach((b) => b.onclick = async () => { await api('chore_reroll', { body: { id: +b.dataset.rr } }); corvees(); });
  V().querySelectorAll('[data-ed]').forEach((b) => b.onclick = () => { corvees(j.items.find((x) => +x.id === +b.dataset.ed)); setTimeout(() => $('#cf').scrollIntoView({ behavior: 'smooth' }), 50); });
  V().querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => { if (confirm('Supprimer cette tâche ?')) { await api('chore_del', { body: { id: +b.dataset.del } }); corvees(); } });
  $('#cf').onsubmit = async (ev) => {
    ev.preventDefault();
    const r = await api('chore_save', { body: { id: e.id, site: $('#cs').value, title: $('#ct').value, info: $('#ci').value, service: $('#cv').value, every_days: +$('#ce').value, weekday: +$('#cw').value, photo_req: +$('#cp').value, user_id: +$('#cu').value || 0 } });
    if (!r.ok) { $('#er').textContent = r.error; return; } corvees();
  };
}

// ---------- photos à vérifier ----------
let VF = 0; // demande ouverte depuis la notification
const imgs = (p) => (p || '').split(',').filter(Boolean).map((f) => `<img src="api.php?a=photo&f=${encodeURIComponent(f)}" alt="Photo" loading="lazy">`).join('');
async function verif() {
  const j = await api('verif_list');
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  refreshPending();
  const card = (x, big) => `<div class="card stack" style="padding:14px;${big ? 'border:2px solid var(--or)' : ''}" data-v="${x.id}">
    <div class="row" style="flex-wrap:wrap;gap:6px"><b class="grow" style="${big ? 'font-size:19px' : ''}">${esc(x.task_title)}</b><span class="tag y">${esc((x.user_name || '').split(' ')[0])}</span></div>
    <small class="mut">${esc(SITES[x.site]?.name || x.site)} · service du ${x.svc === 'midi' ? 'midi' : 'soir'} · ${esc(hm(x.created_at))}${x.asked_name && ROLE === 'admin' ? ' · demandé à ' + esc(x.asked_name.split(' ')[0]) : ''}</small>
    ${x.ai_note ? `<div class="banner" style="border-color:var(--gold)">🤖 ${esc(x.ai_note)}</div>` : ''}
    <div class="thumbs ${big ? 'big' : ''}">${imgs(x.photo)}</div>
    <input data-why="${x.id}" placeholder="Raison du refus (l'employé la verra)">
    <div class="row" style="gap:8px"><button class="btn ok grow" data-ok="${x.id}">✅ Accepter</button><button class="btn ghost grow" data-no="${x.id}" style="border-color:var(--bad);color:var(--bad)">❌ Refuser</button></div></div>`;
  const focus = VF ? j.items.find((x) => x.id == VF) : null;
  const rest = j.items.filter((x) => !focus || x.id != focus.id);
  let h = '';
  if (VF && !focus) h += '<div class="banner">Cette photo a déjà été traitée (ou n\'est pas pour toi).</div>';
  if (focus) h += `<p class="mut" style="margin:0 0 8px">Photo qu'on te demande de vérifier :</p>${card(focus, true)}`;
  if (rest.length) h += `<h2>${focus ? 'Autres photos en attente' : 'En attente'}</h2><div class="stack">${rest.map((x) => card(x)).join('')}</div>`;
  if (!j.items.length) h += '<div class="banner">✅ Aucune photo en attente. L\'employé choisit qui doit vérifier quand l\'IA doute d\'une photo.</div>';
  if (!focus) h = `<p class="mut" style="margin:0 0 10px">L'employé n'est pas bloqué : la tâche est déjà cochée. Si tu refuses, elle redevient à faire et il est prévenu avec ta raison.</p>` + h;
  h += `<h2>Historique${ROLE === 'admin' ? '' : ' (dernières 24 h)'}</h2><div id="vh" class="stack"><span class="mut">Chargement…</span></div>`;
  V().innerHTML = h;
  V().querySelectorAll('.thumbs img').forEach((im) => im.onclick = () => lightbox(im.src));
  const done = async (id, body, b) => { b.disabled = true; const r = await api('verif_decide', { body: Object.assign({ id }, body) }); if (!r.ok) alert(r.error); VF = 0; history.replaceState(null, '', location.pathname); verif(); };
  V().querySelectorAll('[data-ok]').forEach((b) => b.onclick = () => done(+b.dataset.ok, { ok: 1 }, b));
  V().querySelectorAll('[data-no]').forEach((b) => b.onclick = () => done(+b.dataset.no, { ok: 0, why: (V().querySelector(`[data-why="${b.dataset.no}"]`) || {}).value || '' }, b));
  verifHistory();
}
async function verifHistory() {
  const j = await api('verif_history'); const box = $('#vh'); if (!box) return;
  if (!j.ok) { box.innerHTML = `<span class="err">${esc(j.error)}</span>`; return; }
  if (!j.items.length) { box.innerHTML = `<div class="banner">Aucune décision ${ROLE === 'admin' ? 'pour le moment' : 'ces dernières 24 h'}.</div>`; return; }
  const aft = (x) => { const c = x.after; if (x.status === 'ok') return ''; if (!c) return '<div class="mut">↻ Pas encore refait.</div>';
    const st = c.rv === 'pending' ? '⏳ nouvelle photo en attente de vérification' : c.rv === 'ok' ? '✅ nouvelle photo acceptée' : c.rv === 'no' ? '❌ nouvelle photo refusée' : '✔️ refait, photo passée sans doute (IA)';
    return `<div><small class="mut">Après (${esc(hm(c.done_at))}) · ${st}</small><div class="thumbs">${imgs(c.photo)}</div></div>`; };
  box.innerHTML = j.items.map((x) => `<div class="card stack" style="padding:12px 14px"><div class="row" style="flex-wrap:wrap;gap:6px"><b class="grow">${esc(x.task_title)}</b><span class="tag" style="background:${x.status === 'ok' ? 'var(--ok)' : 'var(--bad)'};color:#fff">${x.status === 'ok' ? '✅ Acceptée' : '❌ Refusée'}</span></div>
    <small class="mut">${esc(fdate((x.decided_at || x.created_at).slice(0, 10)))} ${esc(hm(x.decided_at || x.created_at))} · ${esc(SITES[x.site]?.name || x.site)} · ${esc((x.user_name || '').split(' ')[0])} · par ${esc((x.by_name || '').split(' ')[0])}</small>
    ${x.why ? `<div>💬 ${esc(x.why)}</div>` : ''}
    <div><small class="mut">${x.status === 'ok' ? 'Photo' : 'Avant (photo refusée)'}</small><div class="thumbs">${x.photo ? imgs(x.photo) : '<span class="mut">photo supprimée (plus de 40 jours)</span>'}</div></div>${aft(x)}</div>`).join('');
  box.querySelectorAll('.thumbs img').forEach((im) => im.onclick = () => lightbox(im.src));
}
// ---------- tour de contrôle ----------
async function tour() {
  const j = await api('control');
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const C = { '-1': ['#8a8178', '⚪', 'Fermé'], 0: ['var(--ok)', '🟢', 'Tout va bien'], 1: ['var(--gold)', '🟠', 'À surveiller'], 2: ['var(--bad)', '🔴', 'Urgent'] };
  const worst = Math.max(...j.sites.map((x) => x.lvl));
  const adm = ROLE === 'admin', go = (k) => (k ? ` data-go="${k}" style="cursor:pointer"` : ''), tmpT = 'releves';
  const whyGo = (w) => /alerte/i.test(w) ? (adm ? 'alertes' : '') : /temp|relev/i.test(w) ? tmpT : /livraison/i.test(w) ? 'livraisons' : /signal/i.test(w) ? 'signalements' : /photo|v[ée]rif/i.test(w) ? 'verif' : /rapport/i.test(w) ? 'rapports' : '';
  const quick = [adm && pend.alerts ? ['alertes', '🔔 Alertes', pend.alerts] : null, pend.verif ? ['verif', '📸 Photos à vérifier', pend.verif] : null, pend.reports ? ['rapports', '📝 Rapports', pend.reports] : null].filter(Boolean);
  V().innerHTML = `<p class="mut" style="margin:0 0 10px">${worst < 0 ? 'Les deux pizzerias sont fermées pour le moment.' : worst === 0 ? '✅ Tout est en ordre dans les deux pizzerias.' : worst === 1 ? '🟠 Quelques points à surveiller.' : '🔴 Il y a de l\'urgent à regarder.'} · mis à jour à ${esc(j.now)} (actualisé tout seul)</p>
  ${quick.length ? `<div class="row" style="flex-wrap:wrap;gap:8px;margin-bottom:12px">${quick.map((q) => `<button class="btn small" data-go="${q[0]}">${q[1]} · ${q[2]}</button>`).join('')}</div>` : ''}
  <div class="stack">${j.sites.map((x) => {
    const c = C[x.lvl], pc = x.total ? Math.round(100 * x.done / x.total) : 0;
    return `<div class="card stack" style="padding:16px;border:2px solid ${c[0]}">
      <div class="row" style="gap:10px"><b class="grow" style="font-size:19px">${esc(x.name)}</b><span class="tag" style="background:${c[0]};color:#191517;font-weight:800">${c[1]} ${c[2]}</span></div>
      ${x.why.length ? `<div style="color:${c[0]}">${x.why.map((w) => { const g = whyGo(w); return '<span' + go(g) + '>• ' + esc(w) + (g ? ' ›' : '') + '</span>'; }).join('<br>')}</div>` : ''}
      ${x.alerts.map((a) => `<div class="banner" ${adm ? 'data-go="alertes"' : ''} style="border-color:var(--bad);${adm ? 'cursor:pointer' : ''}">⚠️ <small class="mut">${esc(a.at)}</small> ${esc(a.msg)}${adm ? ' <b>›</b>' : ''}</div>`).join('')}
      <div><small class="mut">Service du ${x.svc === 'midi' ? 'midi' : 'soir'}${x.closed ? ' · ✅ clôturé' : ''}</small>
        <div class="bar" style="margin:6px 0 4px"><i style="width:${pc}%"></i></div><b>${x.done}</b> / ${x.total} tâches (${pc} %)</div>
      <div>👥 ${x.present.length ? x.present.map((p) => `<b>${esc(p.name)}</b> <small class="mut">${esc(p.at)}</small>`).join(' · ') : '<span class="mut">personne de connecté</span>'}</div>
      <div class="row" style="flex-wrap:wrap;gap:6px"><span class="tag ${x.miss.length ? 'y' : ''}" data-go="${tmpT}" style="cursor:pointer;${x.miss.length ? '' : 'color:var(--cream);border:1px solid var(--bd)'}">🌡️ ${x.miss.length ? 'manque : ' + esc(x.miss.join(', ')) : 'températures OK'}</span>${x.nc ? `<span class="tag" data-go="${tmpT}" style="background:var(--bad);color:#fff;cursor:pointer">${x.nc} hors limites</span>` : ''}<span class="tag" data-go="livraisons" style="color:var(--cream);border:1px solid var(--bd);cursor:pointer">📦 ${x.recep} livraison${x.recep > 1 ? 's' : ''} aujourd'hui</span>${x.reports ? `<span class="tag y" data-go="signalements" style="cursor:pointer">⚠️ ${x.reports} signalement${x.reports > 1 ? 's' : ''}</span>` : ''}</div>
    </div>`;
  }).join('')}</div>${ROLE === 'admin' ? `<a class="btn ghost" style="margin-top:14px;display:block;text-align:center" href="api.php?a=export&month=${new Date().toISOString().slice(0, 7)}" target="_blank">📄 Rapport HACCP du mois (PDF)</a>` : ''}`;
  V().querySelectorAll('[data-go]').forEach((b) => b.onclick = () => { tab = b.dataset.go; history.replaceState(null, '', location.pathname); shell(); });
}

// ---------- panneau « En direct » : un seul beau tableau, chaque ligne se déplie ----------
async function direct() {
  const j = await api('live'); if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error || 'Erreur')}</p>`; return; }
  const adm = ROLE === 'admin';
  if (window.__dsc) { clearInterval(window.__dsc); window.__dsc = null; }
  const old = document.querySelector('#dtab'), keep = old ? old.scrollTop : 0;
  const openIds = new Set([...document.querySelectorAll('#dtab tr.dt-open')].map((r) => r.dataset.k));
  const cell = 'padding:10px 12px;border-bottom:1px solid rgba(255,255,255,.07)';
  const rows = j.board.map((b, i) => {
    const nd = b.fin + b.did, nl = b.left.length, tot = nd + nl, fn1 = b.name.split(' ')[0], pc = tot ? Math.round(nd / tot * 100) : 0;
    const fini = b.here && tot > 0 && nl === 0, k = 'r' + i, op = openIds.has(k);
    const st = !b.here ? '<span style="color:var(--bad)">🔴 Absent</span>' : fini ? '<span style="color:var(--ok);font-weight:700">✅ Fini</span>' : '<span style="color:var(--or)">🟢 En cours</span>';
    const site = b.here ? `<span class="chip" style="font-size:11px;padding:2px 8px;background:${b.wk === 'LDB' ? '#3aa0ff;color:#06131f' : 'var(--or);color:#191517'}">${esc(b.wk)}</span>` : '<span class="mut">–</span>';
    const flag = (b.wrong ? `<div style="font-size:11px">⚠️ prévu à ${esc(b.pk)}</div>` : '') + (b.off ? `<div style="font-size:11px;color:var(--bad)">⚠️ ${b.sc ? 'école au planning' : 'pas prévu'}</div>` : '');
    const reste = b.here ? (nl ? `<span style="font-size:13px">${esc(b.left[0])}</span>${nl > 1 ? ` <span class="chip" style="font-size:11px;padding:1px 7px">+${nl - 1}</span>` : ''}` : tot ? '<span class="mut">Tout est fait 🎉</span>' : '<span class="mut">Rien à faire</span>') : `<span class="mut" style="font-size:12px">${b.plan ? 'prévu ' + esc(b.pk) + ' à ' + esc(b.plan) : ''}</span>`;
    const main = `<tr class="dt-row ${op ? 'dt-open' : ''}" data-k="${k}" style="cursor:${b.here ? 'pointer' : 'default'};${b.here ? '' : 'opacity:.55'}"><td style="${cell}"><b>${esc(fn1)}</b>${flag}</td><td style="${cell}">${site}</td><td style="${cell};min-width:96px"><div class="bar" style="height:7px"><i style="width:${pc}%"></i></div><small class="mut">${b.here ? nd + '/' + tot : '–'}</small></td><td style="${cell}">${st}</td><td style="${cell}">${reste}</td><td style="${cell};width:18px" class="mut">${b.here ? '<span class="dt-ar">▾</span>' : ''}</td></tr>`;
    if (!b.here) return main;
    const det = `<tr class="dt-det" data-k="${k}" style="${op ? '' : 'display:none'}"><td colspan="6" style="padding:6px 14px 14px;background:rgba(255,255,255,.03);border-bottom:1px solid rgba(255,255,255,.07)"><div style="font-size:13px;line-height:1.6">${(b.dn || []).map((x) => `<div style="color:var(--ok)">✓ ${esc(x)}</div>`).join('')}${b.left.map((x) => `<div style="color:var(--or)">• ${esc(x)}</div>`).join('')}${tot ? '' : '<span class="mut">Rien à faire pour l\'instant</span>'}<small class="mut">Connecté depuis ${esc(b.at)} · ${esc(b.where || '')}</small></div><div style="margin-top:8px;display:flex;gap:6px;flex-wrap:wrap">${adm && b.uid ? `<button class="btn small ghost" data-as="${b.uid}">👁️ Voir comme ${esc(fn1)}</button>` : ''}${b.uid ? `<button class="btn small ghost" data-ph="${b.uid}" data-kn="${esc(fn1)}">📷 Photos</button><button class="btn small ghost" data-kick="${b.uid}" data-kn="${esc(fn1)}">⏏ Déconnecter</button>` : ''}</div></td></tr>`;
    return main + det;
  }).join('');
  V().innerHTML = `<div class="banner" style="margin-bottom:12px;border-color:var(--gold)"><b style="color:var(--gold)">👥 En direct · service du ${j.svc === 'midi' ? 'midi' : 'soir'}</b><div class="mut small">Mis à jour tout seul. Touche une ligne pour voir le détail, les photos, déconnecter.</div></div>
  <div id="dtab" style="max-height:68vh;overflow-y:auto;border:1px solid var(--gold);border-radius:14px;background:rgba(255,255,255,.02)"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead style="position:sticky;top:0;z-index:2;background:#191517"><tr style="color:var(--gold);text-transform:uppercase;font-size:11px;letter-spacing:.06em">${['Nom', 'Site', 'Avancée', 'État', 'Reste à faire', ''].map((h) => `<th align="left" style="padding:10px 12px;border-bottom:2px solid var(--gold)">${h}</th>`).join('')}</tr></thead><tbody>${rows || '<tr><td colspan="6" style="padding:14px" class="mut">Personne de connecté ni de prévu pour l\'instant.</td></tr>'}</tbody></table></div>`;
  const dt = V().querySelector('#dtab');
  dt.scrollTop = keep;
  dt.querySelectorAll('tr.dt-row').forEach((r) => r.onclick = () => {
    const d = dt.querySelector(`tr.dt-det[data-k="${r.dataset.k}"]`); if (!d) return;
    const o = d.style.display === 'none'; d.style.display = o ? '' : 'none'; r.classList.toggle('dt-open', o); r.querySelector('.dt-ar').textContent = o ? '▴' : '▾';
  });
  dt.querySelectorAll('tr.dt-open .dt-ar').forEach((a) => a.textContent = '▴');
  let dir = 1, pause = 0;
  const hold = () => { pause = Date.now() + 10000; };
  ['pointerdown', 'wheel', 'touchstart'].forEach((ev) => dt.addEventListener(ev, hold, { passive: true }));
  window.__dsc = setInterval(() => {
    if (!document.body.contains(dt)) { clearInterval(window.__dsc); return; }
    if (Date.now() < pause || dt.querySelector('tr.dt-open') || dt.scrollHeight <= dt.clientHeight + 2) return;
    dt.scrollTop += dir;
    if (dt.scrollTop + dt.clientHeight >= dt.scrollHeight - 1) { dir = -1; pause = Date.now() + 2500; } else if (dt.scrollTop <= 0) { dir = 1; pause = Date.now() + 2500; }
  }, 40);
  dt.querySelectorAll('[data-ph]').forEach((k) => k.onclick = async (e) => { e.stopPropagation(); k.disabled = true; await userPhotos(+k.dataset.ph, k.dataset.kn); k.disabled = false; });
  dt.querySelectorAll('[data-kick]').forEach((k) => k.onclick = async (e) => {
    e.stopPropagation(); if (!confirm('Déconnecter ' + k.dataset.kn + ' du service ?\nSes tâches restantes seront redistribuées aux autres.')) return;
    k.disabled = true; const r = await api('presence_kick', { body: { id: +k.dataset.kick } });
    if (!r.ok) { alert(r.error || 'Impossible de déconnecter.'); k.disabled = false; return; }
    direct();
  });
}
async function userPhotos(uid, name) {
  const r = await api('user_photos', { q: { id: uid } });
  const o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;z-index:85;background:rgba(0,0,0,.92);overflow:auto;padding:20px';
  const zoom = (src) => { const z = document.createElement('div'); z.style.cssText = 'position:fixed;inset:0;z-index:95;background:#000;display:flex;align-items:center;justify-content:center'; z.innerHTML = `<img src="${src}" style="max-width:100%;max-height:100%">`; z.onclick = () => z.remove(); document.body.appendChild(z); };
  o.innerHTML = `<div style="max-width:560px;margin:0 auto"><div class="row" style="margin-bottom:12px"><h2 class="grow" style="margin:0">📷 Photos de ${esc(name)}</h2><button class="btn ghost small" id="vpx">Fermer</button></div>${!r.ok ? `<p class="err">${esc(r.error || 'Erreur')}</p>` : r.items.length ? r.items.map((it) => `<div class="card stack" style="margin-bottom:10px"><b>${esc(it.title)}</b><small class="mut">${esc(it.site)} · ${esc(it.at)}</small><div class="row" style="flex-wrap:wrap;gap:6px">${it.photos.map((p) => `<img data-z src="api.php?a=photo&f=${encodeURIComponent(p)}" loading="lazy" style="height:110px;border-radius:10px;cursor:zoom-in">`).join('')}</div></div>`).join('') : '<p class="mut">Aucune photo aujourd\'hui.</p>'}</div>`;
  document.body.appendChild(o); o.querySelector('#vpx').onclick = () => o.remove(); o.querySelectorAll('[data-z]').forEach((i) => i.onclick = () => zoom(i.src));
}
// ---------- jours fermés exceptionnellement ----------
async function fermes() {
  V().innerHTML = '<p class="mut">Chargement…</p>';
  const r = await api('closure_list'); if (!r.ok) { V().innerHTML = '<div class="banner bad">' + esc(r.error || 'Erreur') + '</div>'; return; }
  const fd = (d) => new Date(d + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const fut = r.items.filter((x) => x.day >= r.today), past = r.items.filter((x) => x.day < r.today).reverse();
  const row = (x) => `<div class="card row" style="padding:10px 14px;justify-content:space-between;gap:10px"><div><b>${esc(fd(x.day))}</b>${x.day === r.today ? ' <span class="pill">aujourd\'hui</span>' : ''}<div class="mut small">${esc(x.reason || 'Sans motif')} · ajouté par ${esc(x.created_by)}</div></div><button class="btn ghost small" data-del="${x.id}">Retirer</button></div>`;
  V().innerHTML = `<div class="banner" style="margin-bottom:12px">🔒 Les jours ajoutés ici sont <b>fermés pour les deux pizzerias</b> : les employés n'ont pas accès à l'appli et aucune alerte n'est envoyée ce jour-là. Toi et Jérôme gardez l'accès.</div>
    <form id="cf" class="card stack" style="padding:14px;gap:8px"><b>Ajouter une fermeture</b>
      <div class="row" style="gap:8px;flex-wrap:wrap"><label class="grow">Du<input type="date" id="cd" min="${r.today}" required></label><label class="grow">Au (facultatif)<input type="date" id="ct" min="${r.today}"></label></div>
      <input id="cr" placeholder="Motif (ex. Jour férié, travaux, congés…)" maxlength="150"><button class="btn">Ajouter</button><div id="ce" class="bad small"></div></form>
    <h3 style="margin:16px 0 8px">À venir</h3><div class="stack">${fut.map(row).join('') || '<p class="mut">Aucun jour de fermeture prévu.</p>'}</div>
    ${past.length ? '<h3 style="margin:16px 0 8px">Passés (30 derniers jours)</h3><div class="stack">' + past.map(row).join('') + '</div>' : ''}`;
  $('#cf').onsubmit = async (e) => { e.preventDefault(); const d = $('#cd').value, t = $('#ct').value || d; const x = await api('closure_add', { body: { day: d, to: t, reason: $('#cr').value.trim() } }); if (!x.ok) { $('#ce').textContent = x.error || 'Erreur'; return; } fermes(); };
  V().querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => { if (!confirm('Retirer cette fermeture ? Les employés pourront de nouveau se connecter ce jour-là.')) return; await api('closure_del', { body: { id: +b.dataset.del } }); fermes(); });
}
// ---------- assistant IA ----------
let AST = [];
function assistant() {
  const ex = ROLE === 'admin' ? ['Qui n\'a pas fait la hotte cette semaine ?', 'Quel appareil a eu le plus de températures hors limites ?', 'Qui était présent hier soir à la 400 ?', 'Combien de photos ont été refusées par l\'IA ?'] : ['Qui était présent ce soir ?', 'Y a-t-il eu des températures hors limites ?', 'Quelles tâches n\'ont pas été faites ?'];
  V().innerHTML = `<div class="banner" style="margin-bottom:12px">🤖 Pose une question sur les services, les photos, les températures, les livraisons et le planning. Je regarde les <b>${ROLE === 'admin' ? '30 derniers jours' : '24 dernières heures'}</b> et je ne modifie rien.</div>
    <div id="ach" class="stack"></div>
    <div class="row" style="flex-wrap:wrap;gap:6px;margin:12px 0">${ex.map((e) => `<button class="btn ghost small" data-ex="${esc(e)}">${esc(e)}</button>`).join('')}</div>
    <form id="af" class="row" style="gap:8px"><input id="aq" class="grow" placeholder="Ta question…" maxlength="400" autocomplete="off"><button class="btn" id="ab">Envoyer</button></form>`;
  const draw = () => { $('#ach').innerHTML = AST.map((m) => `<div class="card" style="padding:12px 14px;${m.me ? 'background:rgba(255,106,38,.14);margin-left:34px' : 'margin-right:34px'}${m.err ? ';border-color:var(--bad)' : ''}"><span style="white-space:pre-wrap">${esc(m.t)}</span></div>`).join(''); window.scrollTo(0, document.body.scrollHeight); };
  const ask = async (q) => {
    if (!q.trim()) return; AST.push({ me: 1, t: q }); AST.push({ t: '… je regarde les données…', wait: 1 }); draw(); $('#ab').disabled = true; $('#aq').value = '';
    const hist = []; for (let i = 0; i < AST.length - 2; i++) if (AST[i].me && AST[i + 1] && !AST[i + 1].me && !AST[i + 1].err) hist.push([AST[i].t, AST[i + 1].t]);
    const r = await api('assistant_ask', { body: { q, hist: hist.slice(-3) } }); AST.pop();
    AST.push(r.ok ? { t: r.answer } : { t: r.error || 'Erreur', err: 1 }); if ($('#ab')) { $('#ab').disabled = false; draw(); }
  };
  $('#af').onsubmit = (e) => { e.preventDefault(); ask($('#aq').value); };
  V().querySelectorAll('[data-ex]').forEach((b) => b.onclick = () => ask(b.dataset.ex));
  draw();
}

// ---------- export mensuel ----------
function exportPdf() {
  const d = new Date(), pm = new Date(d.getFullYear(), d.getMonth() - 1, 1), ym = (x) => x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0');
  V().innerHTML = `<div class="banner">📄 Registre mensuel prêt à imprimer ou à enregistrer en PDF : températures, non-conformités, services et nettoyage, livraisons, huile. Pratique pour un contrôle sanitaire. <b>Visible uniquement par toi.</b></div>
    <form id="xf" class="card stack" style="margin-top:12px"><div><label>Mois</label><input id="xm" type="month" value="${ym(pm)}" required></div>
    <div><label>Pizzeria</label><select id="xs"><option value="">Les deux pizzerias</option>${Object.entries(SITES).map(([k, s]) => `<option value="${k}">${esc(s.name)}</option>`).join('')}</select></div>
    <label class="row" style="text-transform:none;letter-spacing:0;font-size:15px;color:#fff"><input id="xp" type="checkbox" style="width:24px;min-height:24px"> Inclure les photos (rapport plus long)</label>
    <button class="btn">Ouvrir le registre</button><p class="mut" style="margin:0;font-size:13px">Dans la page qui s'ouvre, appuie sur « Enregistrer en PDF / Imprimer », puis choisis « Enregistrer au format PDF ».</p></form>`;
  $('#xf').onsubmit = (e) => { e.preventDefault(); window.open('api.php?a=export&month=' + encodeURIComponent($('#xm').value) + '&site=' + encodeURIComponent($('#xs').value) + ($('#xp').checked ? '&photos=1' : ''), '_blank'); };
}

// ---------- suivi par employé ----------
const dmin = (m) => Math.floor(m / 60) + 'h' + String(m % 60).padStart(2, '0');
async function suivi() {
  const j = await api('stats', { q: SM ? { month: SM } : {} });
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  SM = j.month;
  const [y, m] = j.month.split('-'), lab = new Date(+y, +m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const shift = (n) => { const d = new Date(+y, +m - 1 + n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const sc = (u) => u.tasks + u.temps + u.deliveries + u.oil;
  const us = [...j.users].sort((a, b) => sc(b) - sc(a) || a.name.localeCompare(b.name, 'fr'));
  const tot = (k) => us.reduce((a, u) => a + u[k], 0);
  V().innerHTML = `<div class="row"><button class="btn ghost small" id="mp" aria-label="Mois précédent">‹</button><b class="grow" style="text-align:center;text-transform:capitalize">${esc(lab)}</b><button class="btn ghost small" id="mn" aria-label="Mois suivant">›</button></div>
    <p class="mut" style="font-size:13px;margin:8px 0">Classement du mois : celui qui fait le plus d'actions (tâches, relevés, livraisons, huile) est en haut.</p>
    <div class="banner"><b>Total équipe :</b> ${tot('tasks')} tâches · ${tot('finished')} parts validées · ${tot('temps')} relevés · ${tot('deliveries')} livraisons · ${tot('oil')} huile</div>
    <div class="stack" style="margin-top:12px">${us.map((u) => `<div class="card stack" style="padding:12px 14px"><div class="row"><b class="grow" style="font-size:17px">${sc(u) && us.indexOf(u) < 3 ? ['🥇', '🥈', '🥉'][us.indexOf(u)] + ' ' : ''}${esc(u.name)}</b><button class="btn ghost small" data-as="${u.id}">👁️ Voir comme</button><span class="tag y">${sc(u)} ACTIONS</span>${u.role === 'manager' ? '<span class="tag o">RESPONSABLE</span>' : ''}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px 14px;font-size:15px">
        <span><b>${u.days}</b> <span class="mut">jour${u.days > 1 ? 's' : ''} d'activité</span></span><span><b>${u.tasks}</b> <span class="mut">tâche${u.tasks > 1 ? 's' : ''}</span></span>
        <span><b>${u.finished}</b> <span class="mut">part${u.finished > 1 ? 's' : ''} validée${u.finished > 1 ? 's' : ''}</span></span><span><b>${u.temps}</b> <span class="mut">relevé${u.temps > 1 ? 's' : ''} °C</span></span>
        <span><b>${u.deliveries}</b> <span class="mut">livraison${u.deliveries > 1 ? 's' : ''}</span></span><span><b>${u.oil}</b> <span class="mut">huile</span></span></div>
      <small class="mut">Planning : ${u.plan_min ? dmin(u.plan_min) + ' par semaine' : 'aucun horaire enregistré'}</small></div>`).join('') || '<div class="banner">Aucun employé.</div>'}</div>`;
  $('#mp').onclick = () => { SM = shift(-1); suivi(); }; $('#mn').onclick = () => { SM = shift(1); suivi(); };
}

// ---------- rapport de la semaine ----------
async function semaine() {
  const j = await api('week_report');
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const dm = (d) => d.slice(8, 10) + '/' + d.slice(5, 7);
  const cnt = (o) => Object.entries(o || {}).map(([n, c]) => `${esc(n)} (${c})`).join(', ');
  V().innerHTML = `<p class="mut" style="margin:0 0 10px">Du ${dm(j.from)} au ${dm(j.to)} (7 derniers jours)</p>
    ${j.sites.map((s) => `<div class="card stack" style="padding:14px;margin-bottom:12px"><b style="font-size:17px">${esc(s.name)}</b>
      <div>🍕 <b>${s.closed}</b> service${s.closed > 1 ? 's' : ''} clôturé${s.closed > 1 ? 's' : ''} sur ${s.services}${s.unclosed ? ` · <span style="color:var(--bad)">${s.unclosed} non clôturé${s.unclosed > 1 ? 's' : ''}</span>` : ''}${s.avg_close ? ` · fin moyenne ${esc(s.avg_close)}` : ''}</div>
      <div>🌡️ <b>${s.temps_total}</b> relevé${s.temps_total > 1 ? 's' : ''} · ${s.temps_nc.length ? `<span style="color:var(--bad)">${s.temps_nc.length} hors limites</span> : ${s.temps_nc.map((t) => esc(dm(t.day) + ' ' + t.equip_name + ' ' + t.val + '°')).join(', ')}` : '<span style="color:var(--ok)">tout est conforme</span>'}</div>
      <div>⚠️ <b>${s.reports}</b> signalement${s.reports > 1 ? 's' : ''}</div></div>`).join('')}
    <div class="card stack" style="padding:14px"><b>👥 Équipe</b>
      <div>🏆 Plus de tâches : ${(j.top || []).map((t, i) => ['🥇', '🥈', '🥉'][i] + ' ' + esc(t.n) + ' (' + t.c + ')').join(' · ') || '—'}</div>
      <div>🤝 Entraide : ${(j.help || []).map((t) => esc(t.n) + ' (' + t.c + ')').join(' · ') || 'pas encore de données'}</div>
      <div>⏰ Retards (plus de 15 min) : ${cnt(j.late) || 'aucun'}</div>
      <div>🚫 Jamais connectés à un service prévu : ${cnt(j.absent) || 'aucun'}</div></div>`;
}

// ---------- entretiens (privé) ----------
const IVK = { entretien: 'ENTRETIEN', positif: 'POINT POSITIF', amelioration: 'À AMÉLIORER', autre: 'NOTE' };
async function entretiens(edit) {
  const j = await api('iv_list');
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const e = edit || { id: '', user_id: '', name: '', day: j.today, kind: 'entretien', note: '', next_day: '' };
  const list = j.items.filter((x) => !IVP_ok(x));
  function IVP_ok(x) { return IVP && String(x.user_id || 'n' + x.name) !== IVP; }
  const upcoming = j.items.filter((x) => x.next_day && x.next_day >= j.today && !IVP_ok(x)).sort((a, b) => a.next_day.localeCompare(b.next_day));
  V().innerHTML = `<div class="banner">🔒 <b>Privé par défaut :</b> une note n'est vue que par toi. Coche « L'employé peut voir… » pour qu'elle apparaisse dans son « Mon suivi » (utile pour préparer l'entretien du mois).</div>
    <div style="margin-top:12px"><label>Voir les entretiens de</label><select id="ip"><option value="">Tout le monde</option>${j.people.map((p) => `<option value="${p.id}" ${IVP === String(p.id) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
    ${upcoming.length ? `<h2>À prévoir</h2><div class="stack">${upcoming.map((x) => `<div class="card row" style="padding:10px 14px"><b class="grow">${esc(x.name)}</b><span class="tag y">${esc(fdate(x.next_day))}</span></div>`).join('')}</div>` : ''}
    <h2>Historique</h2><div class="stack">${list.map((x) => `<div class="card stack" style="padding:12px 14px"><div class="row" style="flex-wrap:wrap;gap:6px"><b class="grow">${esc(x.name)}</b>${x.shared == 1 ? '<span class="tag y">VUE PAR L\'EMPLOYÉ</span>' : ''}<span class="tag ${x.kind === 'positif' ? 'g' : x.kind === 'amelioration' ? 'r' : 'm'}">${IVK[x.kind] || 'NOTE'}</span></div>
      <small class="mut">${esc(fdate(x.day))}${x.next_day ? ' · prochain : ' + esc(fdate(x.next_day)) : ''}</small>
      <div style="white-space:pre-wrap">${esc(x.note)}</div><div class="row"><button class="btn ghost small" data-ed="${x.id}">Modifier</button><button class="btn ghost small" data-del="${x.id}" style="color:var(--or)">Supprimer</button></div></div>`).join('') || '<div class="banner">Aucune note pour le moment.</div>'}</div>
    <h2>${e.id ? 'Modifier la note' : 'Nouvelle note'}</h2><form id="ivf" class="card stack">
      <div><label>Personne</label><select id="iu"><option value="">Choisir…</option>${j.people.map((p) => `<option value="${p.id}" ${String(e.user_id) === String(p.id) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
      <div class="row"><div class="grow"><label>Date</label><input id="id" type="date" value="${esc(e.day)}" required></div><div class="grow"><label>Type</label><select id="ik">${Object.entries(IVK).map(([k, v]) => `<option value="${k}" ${e.kind === k ? 'selected' : ''}>${v[0] + v.slice(1).toLowerCase()}</option>`).join('')}</select></div></div>
      <div><label>Notes</label><textarea id="in" required placeholder="Ce qui a été dit, objectifs, points à suivre…">${esc(e.note)}</textarea></div>
      <label class="row" style="text-transform:none;letter-spacing:0;font-size:15px;color:#fff"><input id="is" type="checkbox" ${e.shared == 1 ? 'checked' : ''} style="width:24px;min-height:24px"> L'employé peut voir cette note dans « Mon suivi »</label>
      <div><label>Prochain entretien (facultatif)</label><input id="ix" type="date" value="${esc(e.next_day || '')}"></div>
      <div class="err" id="er"></div><div class="row"><button class="btn grow">${e.id ? 'Enregistrer' : 'Ajouter la note'}</button>${e.id ? '<button type="button" class="btn ghost" id="cx">Annuler</button>' : ''}</div></form>`;
  $('#ip').onchange = () => { IVP = $('#ip').value; entretiens(); };
  const cx = $('#cx'); if (cx) cx.onclick = () => entretiens();
  V().querySelectorAll('[data-ed]').forEach((b) => b.onclick = () => { entretiens(j.items.find((x) => +x.id === +b.dataset.ed)); setTimeout(() => $('#ivf').scrollIntoView({ behavior: 'smooth' }), 50); });
  V().querySelectorAll('[data-del]').forEach((b) => b.onclick = async () => { if (confirm('Supprimer cette note ?')) { await api('iv_del', { body: { id: +b.dataset.del } }); entretiens(); } });
  $('#ivf').onsubmit = async (ev) => {
    ev.preventDefault();
    const r = await api('iv_save', { body: { id: e.id, user_id: +$('#iu').value || 0, day: $('#id').value, kind: $('#ik').value, note: $('#in').value, next_day: $('#ix').value, shared: $('#is').checked } });
    if (!r.ok) { $('#er').textContent = r.error; return; } entretiens();
  };
}

// ---------- livraisons ----------
async function livraisons() {
  const [j, oh] = await Promise.all([api('recep_hist'), api('oil_hist')]);
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const KL = { frais: 'Frais', surgele: 'Surgelé', sec: 'Sec' };
  V().innerHTML = `<h2>Livraisons reçues</h2><div class="stack">${j.items.map((i) => `<div class="card stack" style="padding:12px 14px"><div class="row"><div class="grow"><b>${esc(i.supplier)}</b> <small class="mut">${esc(i.temp === null ? '' : (KL[i.kind] || '') + ' · ')}${esc(j.sites[i.site]?.name || '')}</small><br><small class="mut">${esc(i.day)} ${hm(i.created_at)} · ${esc(i.user_name)}</small></div>${i.temp === null ? '<span class="tag g">REÇUE</span>' : `<span class="tag ${i.ok == 1 ? 'g' : 'r'}">${i.temp}°C</span>`}</div>
    ${i.ok == 1 ? '' : `<small style="color:var(--bad)">Action : ${esc(i.action || '')}</small>`}
    ${i.photo ? `<div class="thumbs">${i.photo.split(',').map((f) => `<img src="api.php?a=photo&f=${encodeURIComponent(f)}" alt="Bon de livraison" loading="lazy">`).join('')}</div>` : ''}</div>`).join('') || '<div class="banner">Aucune livraison enregistrée.</div>'}</div>
    <h2>Huile de friture</h2><div class="stack">${(oh.ok ? oh.items : []).map((i) => `<div class="card stack" style="padding:10px 14px"><div class="row"><div class="grow"><b>${esc(oh.labels[i.kind] || '')}</b> <small class="mut">${esc(oh.sites[i.site]?.name || '')}</small><br><small class="mut">${esc(i.day)} ${hm(i.created_at)} · ${esc(i.user_name)}</small></div></div>${i.photo ? `<div class="thumbs"><img src="api.php?a=photo&f=${encodeURIComponent(i.photo)}" alt="Photo" loading="lazy"></div>` : ''}</div>`).join('') || '<div class="banner">Aucun relevé d\'huile.</div>'}</div>`;
  bindThumbs(V());
}

// ---------- prix (lus par l'IA sur les factures et bons de livraison) ----------
const CATS = [['boissons', '🥤 Boissons'], ['frais', '🥬 Frais'], ['surgele', '❄️ Surgelé'], ['sec', '📦 Sec'], ['autre', '❔ Non classé']], CAT_ORD = { boissons: 0, frais: 1, surgele: 2, sec: 3, autre: 4 };
const catHead = (c, cols) => `<tr><td colspan="${cols}" style="padding:22px 6px 6px;font-size:16px;font-weight:800;border-bottom:2px solid var(--or,#ee7239)">${(CATS.find((x) => x[0] === c) || CATS[4])[1]}</td></tr>`;
const SITE_NAMES = { '400': 'Pizzeria 400', ldb: 'Pizzeria LDB' };
function siteChips(cur, counts, id) { return `<div class="row" style="flex-wrap:wrap;gap:8px">${['400', 'ldb'].map((k) => `<button class="btn ${cur === k ? '' : 'ghost'} small" data-${id}="${k}">${SITE_NAMES[k]}${counts && counts[k] ? ' (' + counts[k] + ')' : ''}</button>`).join('')}${counts && counts.none ? `<button class="btn ${cur === 'none' ? '' : 'ghost'} small" data-${id}="none">À classer (${counts.none})</button>` : ''}</div>`; }
async function prix() {
  if (!window.__ps) window.__ps = '400';
  const j = await api('prices', { q: { site: window.__ps } });
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const eur = (x) => x.toFixed(2).replace('.', ',') + ' €', dm = (d) => d ? d.slice(8, 10) + '/' + d.slice(5, 7) : '';
  const q0 = (window.__pq || '').toLowerCase(), list = j.items.filter((i) => !q0 || (i.name + ' ' + i.supplier).toLowerCase().includes(q0));
  const tva = (v) => v == null ? '<span class="mut">non connue</span>' : String(v).replace('.', ',') + ' %';
  const cell = (ht, ttc) => (ht == null ? '<span class="mut">HT ?</span>' : '<b>' + eur(ht) + '</b>');
  const row2 = (i) => {
    const pack = i.pack_qty ? `<div style="font-size:12px" class="mut">Pack ×${String(i.pack_qty).replace('.', ',')} : ${i.pack_ht != null ? eur(i.pack_ht) + ' HT' : (i.pack_ttc != null ? eur(i.pack_ttc) + ' TTC' : '')}${i.pack_ttc != null && i.pack_ht != null ? ' → <b>' + eur(i.pack_ttc) + ' TTC</b>' : ''}</div>` : '';
    const bd = 'border-bottom:1px solid rgba(255,255,255,.08);padding:11px 6px;vertical-align:top';
    return `<tr data-pi="${i.id}" style="cursor:pointer"><td style="${bd}"><b style="font-size:15px">${esc(i.name)}</b><br><small class="mut">${dm(i.day)}${i.unit ? ' · /' + esc(i.unit) : ''}</small>${pack}</td>
      <td style="${bd};text-align:right;white-space:nowrap">${cell(i.ht, i.ttc)}</td><td style="${bd};text-align:center;white-space:nowrap">${tva(i.vat)}</td>
      <td style="${bd};text-align:right;white-space:nowrap">${i.ttc != null && i.vat != null ? '<b style="font-size:17px;color:var(--y,#ee7239)">' + eur(i.ttc) + '</b>' : '<span class="mut">' + (i.ttc != null ? eur(i.ttc) + '<br><small>(HT ?)</small>' : '—') + '</span>'}</td>
      <td style="${bd};text-align:right;white-space:nowrap">${i.pct == null ? '' : `<small style="color:var(${i.pct > 0 ? '--bad' : i.pct < 0 ? '--ok' : '--mut'})">${i.pct > 0 ? '▲ +' : i.pct < 0 ? '▼ ' : '= '}${String(i.pct).replace('.', ',')} %</small>`}</td></tr>
      <tr class="pd" hidden data-pdr="${i.id}"><td colspan="5"><small class="mut">${i.hist.map((h) => dm(h[0]) + ' : ' + (h[1] == null ? '?' : eur(h[1]))).join(' · ')}</small>
        <div class="row" style="flex-wrap:wrap;margin-top:6px"><select data-pm="${i.id}" style="max-width:55%"><option value="">Fusionner avec…</option></select><button class="btn ghost small" data-pmb="${i.id}">Fusionner (doublon)</button><select data-pcat="${i.id}" style="max-width:45%">${CATS.map((c) => `<option value="${c[0]}"${(i.cat || 'autre') === c[0] ? ' selected' : ''}>${c[1]}</option>`).join('')}</select><button class="btn ghost small" data-prc="${i.id}">🔍 Revérifier</button><button class="btn ghost small" data-ped="${i.id}">✏️ Corriger le prix</button><button class="btn ghost small" data-pdel="${i.id}">Supprimer (erreur de lecture)</button></div></td></tr>`;
  };
  V().innerHTML = `<h2>Prix des articles</h2>${siteChips(j.site, j.counts, 'ps')}
    <div class="card stack"><p class="mut" style="margin:0;font-size:13px">L'IA lit les factures et les bons de livraison (photos prises à la réception) et tient ce tableau à jour. Prix <b>HT</b>, taux de TVA (2,1 %, 8,5 % ou non connue) et <b>TTC</b> quand la TVA est connue. Pour un pack, tu vois le prix du pack et le prix à l'unité. Tu es prévenu à chaque hausse.</p>
    ${j.ai ? '' : '<div class="banner" style="border-color:var(--bad)">L\'IA n\'est pas activée : ajoute la clé Gemini dans Réglages.</div>'}
    ${j.pending || j.waiting || j.errors ? `<small class="mut">${j.pending || j.waiting ? '🤖 ' + Math.max(j.pending || 0, j.waiting || 0) + ' document(s) à lire (garde cet écran ouvert pour aller plus vite). ' : ''}${j.errors ? j.errors + ' document(s) que l\'IA n\'a pas pu lire.' : ''}</small>` : ''}
    ${j.site === 'none' ? '<small class="mut">Ces lignes ont été lues avant la séparation par pizzeria : supprime-les ou relis-les (bouton « Corriger : tout relire »).</small>' : `<label class="btn" style="text-align:center;cursor:pointer">➕ Ajouter une facture pour ${SITE_NAMES[j.site]} (photo ou PDF)<input id="pf" type="file" accept="image/*,application/pdf" multiple hidden></label>`}
    <input id="pq" placeholder="Chercher un article ou un fournisseur" value="${esc(window.__pq || '')}"><div id="pst" class="mut" style="font-size:13px"></div>${list.length ? '<button class="btn ghost small" id="prr">🔄 Corriger : tout relire avec la nouvelle règle</button>' : ''}</div>
    ${list.length ? `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:14px"><thead><tr class="mut" style="font-size:11px;text-transform:uppercase;letter-spacing:.06em;text-align:left"><th style="padding:6px">Article</th><th style="text-align:right;padding:6px">Prix HT</th><th style="padding:6px">TVA</th><th style="text-align:right;padding:6px">Prix unitaire TTC</th><th style="text-align:right;padding:6px">Évol.</th></tr></thead><tbody>${[...list].sort((a, b) => (CAT_ORD[a.cat] ?? 4) - (CAT_ORD[b.cat] ?? 4) || a.supplier.localeCompare(b.supplier) || a.name.localeCompare(b.name)).map((i, n, arr) => (n && arr[n - 1].cat === i.cat ? '' : catHead(i.cat, 5)) + (n && arr[n - 1].cat === i.cat && arr[n - 1].supplier === i.supplier ? '' : `<tr><td colspan="5" style="padding:12px 6px 4px;font-weight:700;letter-spacing:.05em;text-transform:uppercase;font-size:12px;opacity:.7">${esc(i.supplier)}</td></tr>`) + row2(i)).join('')}</tbody></table></div>` : '<div class="banner">Aucun prix pour l\'instant. Ajoute une facture, ou attends la prochaine livraison photographiée.</div>'}`;
  V().querySelectorAll('[data-pcat]').forEach((sel) => sel.onchange = async () => { const r = await api('price_cat', { body: { id: +sel.dataset.pcat, cat: sel.value } }); if (r.ok) prix(); else alert(r.error || 'Erreur'); });
  V().querySelectorAll('[data-ps]').forEach((b) => b.onclick = () => { window.__ps = b.dataset.ps; window.__pq = ''; prix(); });
  V().querySelectorAll('tr[data-pi]').forEach((c) => c.onclick = (e) => { if (e.target.closest('button,select')) return; const d = V().querySelector('[data-pdr="' + c.dataset.pi + '"]'); if (!d) return; d.hidden = !d.hidden; const sel = d.querySelector('select'); if (!d.hidden && sel && sel.options.length < 2) sel.innerHTML += j.items.filter((o) => o.id !== +c.dataset.pi).map((o) => `<option value="${o.id}">${esc(o.name)} (${esc(o.supplier)})</option>`).join(''); }); // liste de fusion remplie à l'ouverture (tableau plus léger)
  V().querySelectorAll('[data-ped]').forEach((b) => b.onclick = () => { const id = +b.dataset.ped, it = j.items.find((x) => x.id === id); if (!it || b.parentNode.querySelector('.pef')) return; const fd = document.createElement('div'); fd.className = 'pef stack'; fd.style.cssText = 'width:100%;margin-top:8px';
    const v = (x) => x == null ? '' : String(x).replace('.', ',');
    fd.innerHTML = `<small class="mut">Prix d'UN article (si le prix est celui d'un pack, remplis aussi le pack).</small><input inputmode="decimal" placeholder="Prix unitaire HT (€)" value="${v(it.ht)}" data-f="ht"><select data-f="vat"><option value="">TVA non connue</option><option value="2.1"${it.vat == 2.1 ? ' selected' : ''}>TVA 2,1 %</option><option value="8.5"${it.vat == 8.5 ? ' selected' : ''}>TVA 8,5 %</option></select><input inputmode="numeric" placeholder="Pack : nombre d'articles (facultatif)" value="${v(it.pack_qty)}" data-f="pack_qty"><input inputmode="decimal" placeholder="Pack : prix HT du pack (facultatif)" value="${v(it.pack_ht)}" data-f="pack_ht"><button class="btn small" data-f="ok">Enregistrer</button>`;
    b.parentNode.appendChild(fd);
    fd.querySelector('[data-f=ok]').onclick = async () => { const body = { id }; fd.querySelectorAll('input,select').forEach((e) => body[e.dataset.f] = e.value); const r = await api('price_edit', { body }); if (r.ok) prix(); else alert(r.error || 'Erreur'); }; });
  V().querySelectorAll('[data-prc]').forEach((b) => b.onclick = async () => { b.disabled = true; b.textContent = '🤖 Relecture…'; const r = await api('price_recheck', { body: { id: +b.dataset.prc } }); b.disabled = false; b.textContent = '🔍 Revérifier';
    if (!r.ok) { alert(r.error || 'Erreur'); return; } const e = (x) => x == null ? '?' : Number(x).toFixed(2).replace('.', ',') + ' €'; alert(Math.abs((r.old.ht ?? r.old.ttc) - (r.new.ht ?? r.new.ttc)) < 0.005 ? 'Relu : le prix est confirmé (' + e(r.new.ht) + ' HT).' : 'Prix corrigé : ' + e(r.old.ht) + ' → ' + e(r.new.ht) + ' HT.'); prix(); });
  V().querySelectorAll('[data-pdel]').forEach((b) => b.onclick = async () => { if (confirm('Supprimer cette ligne de prix ?')) { await api('price_del', { body: { id: +b.dataset.pdel } }); prix(); } });
  V().querySelectorAll('[data-pmb]').forEach((b) => b.onclick = async () => { const sel = V().querySelector('[data-pm="' + b.dataset.pmb + '"]'); if (!sel.value) { alert('Choisis l\'article avec lequel fusionner.'); return; } if (confirm('Fusionner ces deux articles en un seul ?')) { const r = await api('price_merge', { body: { from: +b.dataset.pmb, to: +sel.value } }); if (r.ok) prix(); else alert(r.error || 'Erreur'); } });
  clearTimeout(window.__pt); if (j.pending || j.waiting) window.__pt = setTimeout(async () => { if (tab !== 'prix' || !$('#pq') || document.activeElement === $('#pq')) return; if (j.ai) await api('price_run', { body: {} }); if (tab === 'prix') prix(); }, 4000); // écran ouvert : lecture accélérée, 3 factures à la fois // lecture en cours : le tableau se rafraîchit seul
  $('#pq').oninput = (e) => { window.__pq = e.target.value; const p = e.target.selectionStart; prix().then(() => { const x = $('#pq'); if (x) { x.focus(); x.setSelectionRange(p, p); } }); };
  if ($('#prr')) $('#prr').onclick = async () => { if (!confirm('Ça va EFFACER le tableau actuel et relire toutes les factures déjà envoyées (sans notification). Les factures en PDF envoyées avant cette mise à jour ne pourront pas être relues. Continuer ?')) return; const r = await api('price_reread', { body: {} }); if (r.ok) { alert(r.docs + ' facture(s) vont être relues, 2 à la fois. Le tableau se remplit petit à petit.'); prix(); } };
  if ($('#pf')) $('#pf').onchange = async (e) => {
    const fs = [...e.target.files].slice(0, 5); if (!fs.length) return; const st = $('#pst'); st.textContent = '🤖 Lecture en cours… (10 à 30 secondes)';
    const fd = new FormData(); fs.forEach((f) => fd.append('files[]', f)); fd.append('site', j.site);
    try { const r = await (await fetch('api.php?a=price_add', { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-EQ': '1' } })).json(); if (r.ok) { st.textContent = r.items ? '✅ ' + r.items + ' prix lus' + (r.hikes ? ' · ' + r.hikes + ' hausse(s)' : '') + ' (' + r.supplier + ')' : 'Aucun prix lu sur ce document.'; setTimeout(prix, 1200); } else st.textContent = '❌ ' + (r.error || 'Erreur'); } catch (x) { st.textContent = '❌ Pas de connexion.'; }
  };
}

// ---------- employés ----------
const inviteMsg = (name, link) => `Salut ${(name || '').split(' ')[0]} ! Voici ton accès à l'appli Pizza Mudio 🍕\n\n1) Ouvre ce lien dans Safari (iPhone) ou Chrome (Android), pas dans WhatsApp, et choisis ton mot de passe :\n${link}\n\n2) Pour te reconnecter ensuite, ouvre toujours : https://equipe.pizzamudio.re\nTon e-mail est celui de l'invitation. Ajoute le site à ton écran d'accueil pour y accéder d'un clic.\n\n⚠️ Le lien du 1) ne marche qu'une seule fois.`;
async function equipe(link, mailed, nm) {
  const j = await api('users');
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  V().innerHTML = `<h2>Équipe</h2><div class="stack">${j.users.map((u) => `<div class="card stack" style="padding:12px 14px"><div class="row"><div class="grow"><b>${esc(u.name)}</b>${u.role !== 'admin' && u.active ? ` <button class="btn ghost small" data-as="${u.id}" style="margin-left:6px">👁️ Voir comme</button>` : ''}${u.role === 'admin' ? ' <span class="tag y">GÉRANT</span>' : u.role === 'manager' ? ' <span class="tag o">RESPONSABLE</span>' : ''}${u.temp_notify == 1 ? ' <span class="tag g">RAPPEL T°</span>' : ''}<br><small class="mut">${esc(u.email)}</small></div>
    ${u.pending == 1 ? '<span class="tag y">INVITÉ</span>' : u.active == 1 ? '<span class="tag g">ACTIF</span>' : '<span class="tag m">BLOQUÉ</span>'}${u.pending == 1 || u.active != 1 ? '' : u.push > 0 ? ' <span class="tag g">🔔 NOTIFS OK</span>' : ' <span class="tag r">🔕 SANS NOTIFS</span>'}</div>
    ${u.role === 'admin' ? `<div class="row"><button class="btn ghost small" data-ph="${u.id}" data-v="${esc(u.phone || '')}">📞 ${u.phone ? 'Modifier mon n°' : 'Ajouter mon n°'}</button></div>` : ''}
    ${u.role === 'admin' ? '' : `<small class="mut">Compte créé par ${esc(u.created_by || 'le gérant')}${u.created_at ? ' le ' + esc(u.created_at.slice(8, 10) + '/' + u.created_at.slice(5, 7) + '/' + u.created_at.slice(0, 4)) : ''}</small>`}
    ${u.role === 'admin' ? '' : `<div class="row" style="flex-wrap:wrap"><button class="btn ghost small" data-dos="${u.id}" data-nm="${esc(u.name)}">📁 Dossier</button><button class="btn ghost small" data-rn="${u.id}" data-nm="${esc(u.name)}">Renommer</button><button class="btn ghost small" data-ph="${u.id}" data-v="${esc(u.phone || '')}">📞 ${u.phone ? 'Modifier le n°' : 'Ajouter le n°'}</button><button class="btn ghost small" data-sr="${u.id}" data-nm="${esc(u.name)}">Suivi à zéro</button>${u.pending == 1 ? `<button class="btn ghost small" data-lk="${esc(u.invite_token)}" data-nm="${esc(u.name)}">Copier le message d'invitation</button>` : ''}<button class="btn ghost small" data-rl="${u.id}" data-v="${u.role === 'manager' ? 'staff' : 'manager'}">${u.role === 'manager' ? 'Retirer l\'accès à toute heure' : 'Accès à toute heure'}</button><button class="btn ghost small" data-ta="${u.id}" data-v="${u.temp_access == 1 ? 0 : 1}">${u.temp_access == 1 ? '🌡️ Accès températures : OUI' : '🌡️ Accès températures : non'}</button><button class="btn ghost small" data-fo="${u.id}" data-v="${u.fixed_only == 1 ? 0 : 1}">${u.fixed_only == 1 ? '📌 Tâches fixes seulement : OUI' : '📌 Tâches fixes seulement : non'}</button><button class="btn ghost small" data-tn="${u.id}" data-v="${u.temp_notify == 1 ? 0 : 1}">${u.temp_notify == 1 ? 'Retirer les rappels de températures' : 'Rappels de températures'}</button><button class="btn ghost small" data-ac="${u.id}" data-v="${u.active == 1 ? 0 : 1}">${u.active == 1 ? 'Retirer l\'accès' : 'Rétablir l\'accès'}</button><button class="btn ghost small" data-rm="${u.id}" style="color:var(--or)">Supprimer</button></div>`}</div>`).join('')}</div>
    <h2>Inviter un employé</h2><form id="inv" class="card stack"><div><label>Prénom</label><input id="in" required></div><div><label>E-mail</label><input id="ie" type="email" required></div>
    <div><label>Type de compte</label><select id="ir"><option value="staff">Employé (heures de service uniquement)</option><option value="manager">Responsable (accès à toute heure)</option></select></div>
    <div class="err" id="er"></div><button class="btn">Créer l'invitation</button>${link ? `<div class="banner"><b>Invitation créée.</b> Aucun e-mail n\'est envoyé : copie le message ci-dessous et envoie-le toi-même (SMS, WhatsApp ou e-mail).<br><span style="word-break:break-all">${esc(link)}</span><br><button type="button" class="btn small" id="cp" style="margin-top:10px">📋 Copier le message à envoyer</button></div>` : ''}</form>`;
  V().querySelectorAll('[data-sr]').forEach((b) => b.onclick = async () => { if (confirm('Remettre à zéro le suivi de ' + b.dataset.nm + ' ? Ses compteurs (Suivi et Mon suivi) repartent de maintenant. Ses anciens rapports restent intacts.')) { await api('user_stats_reset', { body: { id: +b.dataset.sr } }); equipe(); } });
  V().querySelectorAll('[data-ph]').forEach((b) => b.onclick = async () => { const n = prompt('Numéro de téléphone (ex : 0692123456) :', b.dataset.v); if (n === null) return; const r = await api('user_phone', { body: { id: +b.dataset.ph, phone: n } }); if (!r.ok) { alert(r.error); return; } equipe(); });
  V().querySelectorAll('[data-dos]').forEach((b) => b.onclick = () => dossier(+b.dataset.dos, b.dataset.nm));
  V().querySelectorAll('[data-rn]').forEach((b) => b.onclick = async () => { const n = prompt('Nom affiché :', b.dataset.nm); if (n && n.trim()) { await api('user_rename', { body: { id: +b.dataset.rn, name: n.trim() } }); equipe(); } });
  V().querySelectorAll('[data-ac]').forEach((b) => b.onclick = async () => { await api('user_active', { body: { id: +b.dataset.ac, active: +b.dataset.v } }); equipe(); });
  V().querySelectorAll('[data-rl]').forEach((b) => b.onclick = async () => { await api('user_role', { body: { id: +b.dataset.rl, role: b.dataset.v } }); equipe(); });
  V().querySelectorAll('[data-rm]').forEach((b) => b.onclick = async () => { if (confirm('Supprimer ce compte ? Les anciens rapports gardent son prénom.')) { await api('user_del', { body: { id: +b.dataset.rm } }); equipe(); } });
  V().querySelectorAll('[data-fo]').forEach((b) => b.onclick = async () => { await api('user_fixedonly', { body: { id: +b.dataset.fo, on: +b.dataset.v } }); equipe(); });
  V().querySelectorAll('[data-ta]').forEach((b) => b.onclick = async () => { await api('user_tempaccess', { body: { id: +b.dataset.ta, on: +b.dataset.v } }); equipe(); });
  V().querySelectorAll('[data-tn]').forEach((b) => b.onclick = async () => { await api('user_tempnotify', { body: { id: +b.dataset.tn, on: +b.dataset.v } }); equipe(); });
  V().querySelectorAll('[data-lk]').forEach((b) => b.onclick = () => { navigator.clipboard?.writeText(inviteMsg(b.dataset.nm, location.origin + '/?invite=' + b.dataset.lk)); b.textContent = 'Message copié ✓'; });
  const cp = $('#cp'); if (cp) cp.onclick = () => { navigator.clipboard?.writeText(inviteMsg(nm, link)); cp.textContent = 'Message copié ✓'; };
  $('#inv').onsubmit = async (e) => { e.preventDefault(); const r = await api('invite', { body: { name: $('#in').value, email: $('#ie').value, role: $('#ir').value } }); if (!r.ok) { $('#er').textContent = r.error; return; } equipe(r.link, r.mailed, $('#in').value); };
}

// ---------- dossier d'un employé (avertissements, notes, rappels : visibles du gérant seul) ----------
const KIND = { avertissement: '⚠️ Avertissement', note: '📝 Note', rappel: '🔔 Rappel' };
async function dossier(uid, nm) {
  const j = await api('notes_list', { q: { user_id: uid } });
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  V().innerHTML = `<button class="btn ghost small" id="dback">← Équipe</button><h2>📁 Dossier de ${esc(nm)}</h2>
    <p class="mut" style="margin:0 0 8px;font-size:13px">🔒 Visible par toi seul. Ni ${esc((nm || '').split(' ')[0])}, ni Jérôme, ni les autres ne voient ce dossier.</p>
    <form id="nf" class="card stack"><div><label>Type</label><select id="nk"><option value="avertissement">⚠️ Avertissement</option><option value="note">📝 Note</option><option value="rappel">🔔 Rappel</option></select></div>
    <div><label>Titre</label><input id="nt" placeholder="ex : Avertissement retard du 22/12"></div>
    <div><label>Détail (facultatif)</label><textarea id="nb" rows="3"></textarea></div>
    <div><label>Scanner / photo (facultatif)</label><input id="nfiles" type="file" accept="image/*" multiple></div>
    <div><label>Me rappeler le (facultatif)</label><input id="nr" type="date"></div>
    <div class="err" id="ner"></div><button class="btn">Enregistrer dans le dossier</button></form>
    <div class="stack" style="margin-top:12px">${j.items.length ? j.items.map((x) => `<div class="card stack" style="padding:12px 14px"><div class="row"><div class="grow"><b>${KIND[x.kind] || esc(x.kind)} · ${esc(x.title)}</b><br><small class="mut">${esc(x.created_at.slice(8, 10) + '/' + x.created_at.slice(5, 7) + '/' + x.created_at.slice(0, 4))}${x.remind_on ? ' · rappel le ' + esc(x.remind_on.slice(8, 10) + '/' + x.remind_on.slice(5, 7)) : ''}</small></div><button class="btn ghost small" data-nh="${x.id}">Masquer</button></div>
      ${x.body ? `<div style="white-space:pre-wrap">${esc(x.body)}</div>` : ''}${x.photos.map((p) => `<a href="api.php?a=photo&f=${encodeURIComponent(p)}" target="_blank"><img src="api.php?a=photo&f=${encodeURIComponent(p)}" style="max-width:100%;border-radius:8px;margin-top:6px"></a>`).join('')}</div>`).join('') : '<p class="mut">Dossier vide.</p>'}</div>`;
  $('#dback').onclick = () => equipe();
  $('#nf').onsubmit = async (e) => {
    e.preventDefault(); const fd = new FormData(); fd.append('user_id', uid); fd.append('kind', $('#nk').value); fd.append('title', $('#nt').value); fd.append('body', $('#nb').value); fd.append('remind_on', $('#nr').value);
    [...$('#nfiles').files].forEach((f) => fd.append('files[]', f));
    const btn = e.target.querySelector('button'); btn.disabled = true; btn.textContent = 'Envoi…';
    try { const r = await (await fetch('api.php?a=note_add', { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-EQ': '1' } })).json(); if (!r.ok) { $('#ner').textContent = r.error; btn.disabled = false; btn.textContent = 'Enregistrer dans le dossier'; return; } dossier(uid, nm); } catch (er) { $('#ner').textContent = 'Pas de connexion.'; btn.disabled = false; }
  };
  V().querySelectorAll('[data-nh]').forEach((b) => b.onclick = async () => { if (confirm('Masquer cette note du dossier ? Elle n\'est pas supprimée.')) { await api('note_hide', { body: { id: +b.dataset.nh } }); dossier(uid, nm); } });
}

// ---------- réglages ----------
const b64 = (s) => { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };
async function reglages() {
  const j = await api('settings_get'); const cu = await api('cron_url'); const lg = await api('login_log');
  if (!j.ok) { V().innerHTML = `<p class="err">${esc(j.error)}</p>`; return; }
  const ios = /iphone|ipad/i.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  V().innerHTML = `<a class="btn ghost full" href="guide.html" target="_blank" style="margin-bottom:12px">📘 Guide pour les nouveaux (à envoyer ou imprimer)</a>${pushHtml()}
    <h2>Rappels toutes les 15 minutes</h2><div class="card stack"><p class="mut" style="margin:0;font-size:13px">Pour que les alertes partent à l'heure, un service gratuit doit ouvrir ce lien toutes les 15 minutes (par ex. cron-job.org : créer un compte, « Create cronjob », coller le lien, choisir « Every 15 minutes »). Ce lien est secret : ne le partage pas.</p>
      <input id="cu" readonly value="${esc(cu.url || '')}" style="font-size:12px"><button class="btn ghost small" id="cc" style="align-self:flex-start">Copier le lien</button><small class="mut">${cu.last ? 'Dernier passage : ' + esc(fdate(cu.last.slice(0, 10))) + ' à ' + hm(cu.last) : 'Aucun passage enregistré pour le moment.'}</small></div>
    <details class="card" style="padding:0"><summary style="cursor:pointer;list-style:none;padding:14px 16px;display:flex;align-items:center;gap:8px;font-weight:800;text-transform:uppercase;font-size:12px;letter-spacing:1.3px;color:var(--cream)"><span class="grow">Connexions récentes (${(lg.items || []).length})${(lg.items || []).some((x) => x.ok != 1) ? ' · <span style="color:var(--bad)">' + (lg.items || []).filter((x) => x.ok != 1).length + ' échec(s)</span>' : ''}</span><span class="mut" style="font-size:12px;text-transform:none;letter-spacing:0">Touche pour afficher ▾</span></summary><div class="stack" style="padding:0 14px 12px"><p class="mut" style="margin:0;font-size:13px">Les 60 dernières tentatives. Les échecs sont en rouge : si tu vois beaucoup d'essais ratés sur un compte, ce n'est peut-être pas la bonne personne. Après 8 essais ratés en 15 min, le compte est verrouillé et tu reçois une notification.</p>
      ${(lg.items || []).map((x) => `<div class="row" style="gap:8px;font-size:13px;border-top:1px solid var(--bd);padding-top:6px"><span style="color:${x.ok == 1 ? 'var(--ok)' : 'var(--bad)'};font-weight:800">${x.ok == 1 ? '✓' : '✗'}</span><span class="grow"><b>${esc(x.name || x.email || '?')}</b>${x.ok == 1 ? '' : ' <span class="mut">(' + esc(x.note || 'échec') + ')</span>'}<br><span class="mut">${esc(x.at.slice(8, 10) + '/' + x.at.slice(5, 7) + ' ' + x.at.slice(11, 16))} · ${esc(x.ip)}</span></span></div>`).join('') || '<span class="mut">Aucune connexion enregistrée pour le moment.</span>'}</div></details>
    <h2>Heures d'accès des employés</h2><form id="rf" class="card stack"><p class="mut" style="margin:0;font-size:13px">Format : 10:30-14:00, 17:30-22:30. Laisser vide = fermé.</p>
    ${j.hours.map((d) => `<div class="row"><label style="margin:0;width:92px;flex:none">${d.name}</label><input data-d="${d.day}" value="${esc(d.text)}" placeholder="fermé"></div>`).join('')}
    <div class="row"><label style="margin:0;flex:1">Tolérance après la fin (minutes)</label><input id="gr" inputmode="numeric" value="${j.grace}" style="width:90px"></div>
    <div class="row"><label style="margin:0;flex:1">Alerte si midi non clôturé à</label><input id="dm" value="${esc(j.deadline_midi)}" style="width:90px"></div>
    <div class="row"><label style="margin:0;flex:1">Alerte si soir non clôturé à</label><input id="ds" value="${esc(j.deadline_soir)}" style="width:90px"></div>
    <div class="err" id="er"></div><button class="btn">Enregistrer</button></form>
    <h2>IA de contrôle des photos (gratuite)</h2><form id="gf" class="card stack"><p class="mut" style="margin:0;font-size:13px" id="gst">${j.gemini_on ? 'Active ✓ : chaque photo est regardée avant l\'envoi.' : 'Non activée. Crée une clé gratuite sur <b>aistudio.google.com/apikey</b> (connecte-toi avec un compte Google, « Create API key »), puis colle-la ici.'}${j.gemini_err ? '<br><small>Dernière erreur : ' + esc(j.gemini_err) + '</small>' : ''}</p><input id="gk" type="password" autocomplete="off" placeholder="${j.gemini_on ? 'Clé enregistrée (colle une nouvelle clé pour la changer)' : 'Colle la clé ici'}"><div class="row"><button class="btn grow">${j.gemini_on ? 'Changer la clé' : 'Activer l\'IA'}</button>${j.gemini_on ? '<button type="button" class="btn ghost" id="gx">Désactiver</button>' : ''}</div></form>
    <h2>Ce que l'IA des photos a appris</h2><div class="card stack" id="airc"><p class="mut" style="margin:0;font-size:13px">L'IA relit les décisions de Jérôme et les tiennes (photos acceptées ou refusées) à chaque photo, et en tire des règles toutes les 3 h. Tu peux aussi lui écrire tes propres règles : elles passent avant tout.</p><p class="mut" style="margin:0;font-size:13px" id="airs">Chargement…</p><pre id="airr" style="white-space:pre-wrap;margin:0;font:inherit;font-size:13px"></pre><label class="mut" style="font-size:13px">Mes règles (facultatif)</label><textarea id="airh" rows="4" maxlength="900" placeholder="Ex : une photo de plan de travail avec un peu d'eau est acceptée. Une poubelle sans couvercle est toujours refusée."></textarea><div class="row"><button class="btn grow" id="airsave">Enregistrer mes règles</button><button class="btn ghost" id="airnow">Mettre à jour maintenant</button></div></div>
    <h2>Claude en renfort (payant, à l'usage)</h2><form id="cf" class="card stack"><p class="mut" style="margin:0;font-size:13px" id="cst">${j.claude_on ? 'Actif ✓ : prend le relais quand Gemini se trompe ou est saturé (photos, factures, assistant).' : 'Non activé. Crée une clé sur <b>console.anthropic.com</b> (« API keys »), ajoute un peu de crédit, puis colle-la ici. Gemini reste utilisé en premier.'}</p><input id="ck" type="password" autocomplete="off" placeholder="${j.claude_on ? 'Clé enregistrée (colle une nouvelle clé pour la changer)' : 'Colle la clé Claude ici'}"><div class="row"><button class="btn grow">${j.claude_on ? 'Changer la clé' : 'Activer Claude'}</button>${j.claude_on ? '<button type="button" class="btn ghost" id="cx">Désactiver</button>' : ''}</div></form>
    <h2>E-mails d'envoi</h2><form id="sf" class="card stack"><p class="mut" style="margin:0;font-size:13px" id="sst">${j.smtp_on ? 'Actif depuis ' + esc(j.smtp_user) + ' ✓' : 'Non configuré : les e-mails ne partent pas.'}</p><input id="su" type="email" placeholder="adresse Gmail" value="${esc(j.smtp_user)}"><input id="sp" type="password" placeholder="mot de passe d'application Gmail" autocomplete="off"><button class="btn">Enregistrer et tester</button>${j.smtp_on ? '<button type="button" class="btn ghost" id="stt">Tester l\'envoi actuel</button>' : ''}</form>
    <h2>Telegram pour le responsable</h2><form id="tf" class="card stack"><p class="mut" style="margin:0;font-size:13px" id="tst">${j.tg_on ? 'Robot actif ✓ (@' + esc(j.tg_bot) + ')' + (j.tg_linked && j.tg_linked.length ? ' · relié : ' + esc(j.tg_linked.join(', ')) : ' · personne n\'est encore relié.') : 'Non activé. Dans Telegram, ouvre @BotFather, envoie /newbot, puis colle ici le code qu\'il te donne.'}</p><input id="tk" type="password" placeholder="code du robot (BotFather)" autocomplete="off"><button class="btn">Enregistrer le code</button>${j.tg_on ? '<button type="button" class="btn ghost" id="tlk">Relier Jérôme (après son « Démarrer »)</button><button type="button" class="btn ghost" id="ttt">Envoyer un test</button>' + Object.entries(j.tg_groups || {}).map(([id, n]) => '<button type="button" class="btn ghost" data-tggrp="' + (j.tg_group === id ? '' : esc(id)) + '">' + (j.tg_group === id ? 'Quitter le groupe « ' + esc(n) + ' » (retour en messages privés)' : 'Utiliser le groupe « ' + esc(n) + ' »') + '</button>').join('') + (j.tg_mgr || []).filter((m) => (j.tg_linked || []).includes(m.name)).map((m) => '<button type="button" class="btn ghost" data-tgoff="' + m.id + '" data-on="' + ((j.tg_off || []).includes(m.id) ? 0 : 1) + '">' + ((j.tg_off || []).includes(m.id) ? 'Remettre les notifications de l\'appli pour ' : 'Couper les notifications de l\'appli pour ') + esc(m.name.split(' ')[0]) + '</button>').join('') : ''}</form>
    <h2>Sauvegarde complète</h2><div class="card stack"><p class="mut" style="margin:0;font-size:13px">Un seul fichier .zip avec toute la base de données, les fichiers de l'appli, les photos et les réglages, pour la remettre ailleurs. Il contient des secrets : garde-le privé. La préparation peut prendre une minute.</p><a class="btn" href="api.php?a=backup_full" style="text-align:center;display:block">💾 Télécharger la sauvegarde complète</a></div>
    <h2>Mise à jour de l'appli</h2><div class="card stack"><p class="mut" style="margin:0;font-size:13px" id="ust">Dernière mise à jour : ${j.last_update || 'jamais'}</p>${j.upd_check ? `<p class="mut" style="margin:0;font-size:12px">Dernière vérification automatique : ${esc(j.upd_check)}</p>` : ''}<p class="mut" style="margin:0;font-size:12px" id="ucd"></p><button class="btn" id="ub">Mettre à jour maintenant</button><button class="btn ghost" id="uu">↩️ Annuler la dernière mise à jour</button><p class="mut" style="margin:0;font-size:12px">La mise à jour se fait aussi toute seule. Si le site plante après, il revient tout seul en arrière.</p></div>`;
  (async () => { const a = await api('ai_rules_get'); if (!a || !a.ok || !$('#airs')) return; $('#airh').value = a.house || ''; $('#airs').textContent = a.rules ? 'Dernière mise à jour des règles apprises : ' + a.at : 'Pas encore de règles apprises : il faut quelques décisions de Jérôme ou de toi sur des photos.'; $('#airr').textContent = a.rules || ''; })();
  if ($('#airsave')) $('#airsave').onclick = async () => { const r = await api('ai_rules_set', { body: { house: $('#airh').value } }); $('#airs').textContent = r.ok ? 'Tes règles sont enregistrées ✓ (l\'IA les applique dès la prochaine photo).' : r.error; };
  if ($('#airnow')) $('#airnow').onclick = async () => { $('#airs').textContent = 'Mise à jour…'; const r = await api('ai_rules_now', { body: {} }); $('#airs').textContent = r.ok ? 'Règles mises à jour ✓ ' + r.at : 'Pas de mise à jour : ' + (r.msg || r.error); if (r.rules) $('#airr').textContent = r.rules; };
  $('#gf').onsubmit = async (e) => { e.preventDefault(); $('#gst').textContent = 'Test de la clé…'; const r = await api('gemini_set', { body: { key: $('#gk').value } }); $('#gst').textContent = r.ok ? 'Active ✓ : chaque photo est regardée avant l\'envoi.' : r.error; if (r.ok) setTimeout(reglages, 1200); };
  $('#cf').onsubmit = async (e) => { e.preventDefault(); $('#cst').textContent = 'Test de la clé…'; const r = await api('claude_set', { body: { key: $('#ck').value } }); $('#cst').textContent = r.ok ? 'Actif ✓' : r.error; if (r.ok) setTimeout(reglages, 1200); };
  if ($('#cx')) $('#cx').onclick = async () => { await api('claude_set', { body: { key: '' } }); reglages(); };
  if ($('#gx')) $('#gx').onclick = async () => { await api('gemini_set', { body: { key: '' } }); reglages(); };
  const stt = $('#stt'); if (stt) stt.onclick = async () => { $('#sst').textContent = 'Test en cours…'; stt.disabled = true; const r = await api('smtp_test', { body: {} }); stt.disabled = false; $('#sst').textContent = r.ok ? 'Envoi OK ✓ — un e-mail de test vient de vous être envoyé.' : r.error; };
  $('#sf').onsubmit = async (e) => { e.preventDefault(); $('#sst').textContent = 'Test en cours…'; const r = await api('smtp_set', { body: { user: $('#su').value, pass: $('#sp').value } }); $('#sst').textContent = r.ok ? 'Actif ✓ — un e-mail de test vient de vous être envoyé.' : r.error; if (r.ok) $('#sp').value = ''; };
  $('#tf').onsubmit = async (e) => { e.preventDefault(); $('#tst').textContent = 'Test du code…'; const r = await api('tg_set', { body: { token: $('#tk').value } }); if (r.ok) { $('#tk').value = ''; reglages(); } else $('#tst').textContent = r.error; };
  const tl = $('#tlk'); if (tl) tl.onclick = async () => { $('#tst').textContent = 'Recherche…'; let r = await api('tg_link', { body: {} }); if (r.ok && r.choose) { const n = prompt('Plusieurs personnes ont appuyé sur Démarrer. Tape le numéro de celle de Jérôme :\n' + r.choose.map((c, i) => (i + 1) + ' = ' + c.name).join('\n')); const c = r.choose[(+n || 0) - 1]; if (!c) { $('#tst').textContent = 'Annulé.'; return; } r = await api('tg_link', { body: { chat: c.chat, uid: r.uid } }); } if (r.ok) { alert('Relié : ' + r.linked + ' (Telegram : ' + r.tg_name + '). Un message de confirmation vient de partir.'); reglages(); } else $('#tst').textContent = r.error; };
  document.querySelectorAll('[data-tgoff]').forEach((b) => b.onclick = async () => { const r = await api('tg_apponly', { body: { uid: +b.dataset.tgoff, on: +b.dataset.on === 1 } }); if (r.ok) reglages(); else $('#tst').textContent = r.error; });
  document.querySelectorAll('[data-tggrp]').forEach((b) => b.onclick = async () => { const r = await api('tg_group', { body: { chat: b.dataset.tggrp } }); if (r.ok) reglages(); else $('#tst').textContent = r.error; });
  const tt = $('#ttt'); if (tt) tt.onclick = async () => { const r = await api('tg_test', { body: {} }); $('#tst').textContent = r.ok ? 'Test envoyé ✓' : r.error; };
  $('#uu').onclick = async () => { if (!confirm('Revenir à la version d\'avant la dernière mise à jour ?')) return; const r = await api('update_undo', { body: {} }); $('#ust').textContent = r.ok ? 'Retour en arrière fait ✓ (' + r.restored.length + ' fichier(s)) — recharge la page.' : (r.error || 'Échec'); };
  (function () { // petit compte à rebours : prochain passage de la tâche automatique (qui installe aussi les mises à jour)
    clearInterval(window.__ucd); const el = $('#ucd'); if (!el) return;
    const lastMs = j.cron_last ? Date.parse(String(j.cron_last).replace(' ', 'T') + '+04:00') : 0, gap = (j.cron_gap || 0) * 1000, off = (j.srv_now ? j.srv_now * 1000 : Date.now()) - Date.now();
    const tick = () => { if (!lastMs || !gap) { el.textContent = '⏱ Prochaine mise à jour auto : calcul en cours (il faut deux passages)'; return; } let left = lastMs + gap - (Date.now() + off); if (left < 0) { el.textContent = '⏱ Mise à jour auto : en cours ou imminente…'; return; } const m = Math.floor(left / 60000), s = Math.floor(left / 1000) % 60; el.textContent = '⏱ Prochaine mise à jour auto dans ' + m + ':' + String(s).padStart(2, '0'); };
    tick(); window.__ucd = setInterval(tick, 1000);
  })();
  $('#ub').onclick = async () => { $('#ub').disabled = true; $('#ust').textContent = 'Mise à jour…'; const r = await api('update_run', { body: {} }); $('#ub').disabled = false; $('#ust').textContent = r.ok ? (r.changed.length ? r.changed.length + ' fichier(s) mis à jour ✓ — recharge la page.' : 'Déjà à jour ✓') : r.error; };
  $('#cc').onclick = async () => { try { await navigator.clipboard.writeText($('#cu').value); $('#cc').textContent = 'Copié ✓'; } catch (e) { $('#cu').select(); } };
  $('#rf').onsubmit = async (e) => {
    e.preventDefault(); const hours = {}; V().querySelectorAll('[data-d]').forEach((i) => hours[i.dataset.d] = i.value);
    const r = await api('settings_set', { body: { hours, grace: $('#gr').value, deadline_midi: $('#dm').value, deadline_soir: $('#ds').value } });
    $('#er').style.color = r.ok ? 'var(--ok)' : ''; $('#er').textContent = r.ok ? 'Enregistré ✓' : r.error;
  };
  bindPush();
  foldSections(V());
}

// replie chaque section « titre + carte » : on touche le titre pour dérouler
function foldSections(root) {
  [...root.querySelectorAll(':scope > h2')].forEach((h) => {
    const box = h.nextElementSibling; if (!box || !box.classList.contains('card')) return;
    const d = document.createElement('details'); d.className = 'card fold';
    const sm = document.createElement('summary'); sm.innerHTML = `<span class="grow">${h.innerHTML}</span><span class="mut">Touche pour afficher ▾</span>`;
    h.replaceWith(d); d.append(sm, box);
  });
}
function pushHtml() {
  const ios = /iphone|ipad/i.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  return `<h2>Notifications sur ce téléphone</h2><div class="card stack"><p style="margin:0" class="mut" id="pst">${ROLE === 'manager' ? 'Reçois une notification à chaque fin de service.' : 'Reçois une notification à chaque fin de service et pour les alertes.'}</p>
    ${ios && !standalone ? '<div class="banner"><b>iPhone :</b> ouvre ce site dans Safari, touche Partager puis « Sur l\'écran d\'accueil », ouvre l\'icône créée, puis reviens ici.</div>' : ''}
    <div class="row"><button class="btn grow" id="pe">Activer les notifications</button><button class="btn ghost" id="pt">Tester</button></div></div>`;
}
function bindPush() {
  const ios = /iphone|ipad/i.test(navigator.userAgent);
  $('#pe').onclick = async () => {
    const out = $('#pst');
    try {
      if (!('serviceWorker' in navigator) || !('PushManager' in window)) { out.textContent = 'Ce navigateur ne gère pas les notifications' + (ios ? ' (ajoute le site à l\'écran d\'accueil).' : '.'); return; }
      const perm = await Notification.requestPermission();
      if (perm !== 'granted') { out.textContent = 'Notifications refusées dans le navigateur.'; return; }
      const reg = await navigator.serviceWorker.ready;
      const k = await api('push_key');
      const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(k.key) }));
      const r = await api('push_sub', { body: sub.toJSON() });
      out.textContent = r.ok ? 'Notifications activées sur ce téléphone ✓' : r.error;
    } catch (e) { out.textContent = 'Impossible d\'activer : ' + e.message; }
  };
  $('#pt').onclick = async () => { const r = await api('test_push', { body: {} }); $('#pst').textContent = r.ok ? `Test envoyé à ${r.subs} appareil(s).` : r.error; };
}

async function notifs() { V().innerHTML = pushHtml(); bindPush(); }
boot();
