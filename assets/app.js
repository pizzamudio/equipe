'use strict';
const $ = (s, r = document) => r.querySelector(s);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const app = $('#app');
const IC = {
  flame: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3c1 4 5 5 5 10a5 5 0 01-10 0c0-2 1-3 2-4 0 2 1 3 2 3 0-4-1-6 1-9z"/></svg>',
  check: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg>',
  cam: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/></svg>',
  info: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.5"/></svg>',
};
const st = { user: null, sites: {}, actions: [], hours: '', site: localStorage.getItem('site') || '', view: '', timer: null };
let D = null; // données du service en cours
let busy = false;
const OWN = (t) => !!(D && D.readonly && !st.clean && st.user && st.user.role === 'manager' && !t.locked); // tâche réservée au responsable : il peut la cocher directement, sans activer le nettoyage
const RO = () => !!(D && D.readonly && !st.clean); // responsable en mode vérification (sauf s'il active le nettoyage)

const MYV = ((document.querySelector('script[src*="app.js"]') || {}).src || '').split('v=')[1] || '';
(() => { const e = document.createElement('div'); e.className = 'vtag'; e.textContent = 'Application by GRECH · v' + (MYV && !isNaN(MYV) ? (MYV / 10).toFixed(1) : MYV); (document.body || document.documentElement).appendChild(e); })(); // numéro de version, tout en bas
// nouvelle version disponible : l'appli se recharge toute seule dès qu'on ne fait rien d'important (pas pendant une photo ou une saisie)
function checkVer(v, resume) {
  if (!v || !MYV || v === MYV || (st.demo && !resume)) return; // en essai : seulement quand l'appli est rouverte
  if (resume) return Promise.all(['index.html', 'assets/app.js?v=' + v, 'assets/style.css?v=' + v].map((u) => fetch(u, { cache: 'reload' }).catch(() => 0))).then(() => checkVer2(v));
  checkVer2(v);
}
function checkVer2(v) {
  const ae = document.activeElement, typing = ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName);
  if (busy || typing || document.getElementById('ph2') || document.querySelector('input.snapin') || document.getElementById('swp')) { setTimeout(() => checkVer2(v), 5000); return; }
  try { if (sessionStorage.getItem('rv') === v) return; sessionStorage.setItem('rv', v); } catch (e) {}
  location.reload();
}
// l'appli vérifie toute seule s'il y a une nouvelle version : toutes les minutes, et à chaque réouverture (même sans rien toucher)
function pollVer(resume) { fetch('api.php?a=state', { credentials: 'same-origin', headers: { 'X-EQ': '1' }, cache: 'no-store' }).then((r) => r.json()).then((j) => { if (j && j.ver) checkVer(j.ver, resume); }).catch(() => {}); }
setInterval(() => { if (!document.hidden) pollVer(false); }, 60000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) pollVer(true); });
async function api(a, o = {}) {
  const r0 = await api0(a, o); if (r0 && r0.ver) checkVer(r0.ver); return r0;
}
async function api0(a, o = {}) {
  if (st.demo && !['state', 'login', 'logout', 'photo_ai'].includes(a)) return demoApi(a, o); // photo_ai : vrai avis de l'IA même en essai (rien n'est enregistré)
  const url = 'api.php?a=' + a + (o.q ? '&' + new URLSearchParams(o.q) : '');
  const init = { credentials: 'same-origin', headers: { 'X-EQ': '1' } };
  if (o.body) {
    init.method = 'POST';
    if (o.body instanceof FormData) init.body = o.body;
    else { init.body = JSON.stringify(o.body); init.headers['Content-Type'] = 'application/json'; }
  }
  if (init.body instanceof FormData) { if (o.onstage) o.onstage('prep'); init.body = await shrinkForm(init.body); }
  const up = init.body instanceof FormData; let last = null;
  for (let k = 0; k < (up ? 3 : 1); k++) { // les envois de photos sont retentés automatiquement (réseau faible en cuisine)
    try {
      if (up && o.onprogress) { // envoi avec barre de progression
        const res = await new Promise((resolve, reject) => {
          const x = new XMLHttpRequest(); x.open('POST', url); x.withCredentials = true; x.setRequestHeader('X-EQ', '1');
          x.upload.onprogress = (e) => { if (e.lengthComputable) o.onprogress(Math.round(e.loaded / e.total * 100)); };
          x.onload = () => { o.onprogress(100); try { resolve({ status: x.status, json: JSON.parse(x.responseText) }); } catch (er) { resolve({ status: x.status, json: null }); } };
          x.onerror = () => reject(new Error('net')); x.ontimeout = x.onerror; x.timeout = 90000; x.send(init.body);
        });
        if (res.status === 413) return { ok: false, error: 'Photos trop lourdes, réessaie.' };
        if (!res.json) throw new Error('json');
        return res.json;
      }
      const r = await fetch(url, init); offBanner(false);
      if (r.status === 413) return { ok: false, error: 'Photos trop lourdes, réessaie.' };
      const jj = await r.json(); if (!o.body && jj && jj.ok && CACHE_R.includes(a)) ocSet(a, o, jj); return await ovl(a, o, jj);
    } catch (e) { last = e; if (k < 2 && up && navigator.onLine) await new Promise((res) => setTimeout(res, 1500 * (k + 1))); }
  }
  if (QUEUE_R.includes(a) && init.body instanceof FormData && !st.demo) { const e = await enqueue(a, init.body); if (e) { offBanner(true); qToast('📡 Gardé sur ton téléphone : envoi automatique dès que le réseau revient'); setTimeout(syncQueue, 4000); return { ok: true, queued: true }; } }
  const cj = !o.body && CACHE_R.includes(a) ? ocGet(a, o) : null; if (cj) { offBanner(true); return await ovl(a, o, Object.assign({}, cj, { offline: true })); }
  offBanner(true); return { ok: false, net: true, error: 'Pas de connexion. Réessaie.' };
}
// ---------- mode hors réseau : tout est gardé sur le téléphone puis envoyé au retour du réseau ----------
const CACHE_R = ['service', 'temps', 'recep_today', 'oil_info', 'state', 'planning', 'my_follow', 'report_list'], QUEUE_R = ['check', 'temp_save', 'recep_save', 'oil_save', 'report_create', 'finish'];
const ocKey = (a, o) => 'oc:' + a + ':' + ((o.q && o.q.site) || '') + ':' + ((o.q && o.q.month) || '');
function ocSet(a, o, j) { try { const c = Object.assign({}, j); delete c.ver; delete c.aver; localStorage.setItem(ocKey(a, o), JSON.stringify({ t: Date.now(), j: c })); } catch (e) {} }
function ocGet(a, o) { try { const c = JSON.parse(localStorage.getItem(ocKey(a, o)) || 'null'); if (c && Date.now() - c.t < 12 * 3600 * 1000) return c.j; } catch (e) {} return null; }
const OQ = {
  db: null,
  open() { return new Promise((res, rej) => { if (this.db) return res(this.db); if (!window.indexedDB) return rej(new Error('idb')); const r = indexedDB.open('eq-offline', 1); r.onupgradeneeded = () => r.result.createObjectStore('q', { keyPath: 'id' }); r.onsuccess = () => { this.db = r.result; res(r.result); }; r.onerror = () => rej(r.error); }); },
  async all() { const db = await this.open(); return new Promise((res) => { const r = db.transaction('q').objectStore('q').getAll(); r.onsuccess = () => res((r.result || []).sort((x, y) => x.ts - y.ts)); r.onerror = () => res([]); }); },
  async count() { return (await this.all()).length; },
  async put(e) { const db = await this.open(); return new Promise((res, rej) => { const t = db.transaction('q', 'readwrite'); t.objectStore('q').put(e); t.oncomplete = () => res(); t.onerror = () => rej(t.error); }); },
  async del(id) { const db = await this.open(); return new Promise((res) => { const t = db.transaction('q', 'readwrite'); t.objectStore('q').delete(id); t.oncomplete = () => res(); t.onerror = () => res(); }); },
};
async function enqueue(a, fd) {
  try {
    const arr = []; for (const [k, v] of fd.entries()) arr.push([k, v instanceof Blob ? { blob: v, name: v.name || 'photo.jpg' } : v]);
    if (a === 'check' && fd.get('done') !== '0') { const hasPh = arr.some((x) => /^photo/.test(x[0])), n = hasPh ? '📡 Fait hors réseau, photo non vérifiée par l\'IA' : '📡 Fait hors réseau', i = arr.findIndex((x) => x[0] === 'ai_note'); if (i < 0) arr.push(['ai_note', n]); else arr[i][1] = n + ' · ' + arr[i][1]; }
    const e = { id: (window.crypto && crypto.randomUUID) ? crypto.randomUUID() : Date.now() + '-' + Math.random().toString(36).slice(2), a, site: String(fd.get('site') || ''), ts: Math.floor(Date.now() / 1000), un: st.user ? st.user.name : '', arr };
    await OQ.put(e); return e;
  } catch (x) { return null; }
}
async function ovl(a, o, j) { // montre tout de suite ce qui a été fait hors réseau (pas encore envoyé)
  if (!j || !j.ok || (a !== 'service' && a !== 'temps')) return j;
  let items; try { items = await OQ.all(); } catch (e) { return j; } if (!items.length) return j;
  const site = (o.q && o.q.site) || st.site, fv = (e, k) => { const x = e.arr.find((p) => p[0] === k); return x ? x[1] : null; };
  if (a === 'service' && Array.isArray(j.tasks)) {
    items.filter((e) => e.site === site).forEach((e) => {
      if (e.a === 'check' && String(fv(e, 'done')) !== '0') { const t = j.tasks.find((x) => +x.id === +fv(e, 'task_id')); if (t && !t.done) { t.done = true; t.by = (st.user && st.user.name) || 'moi'; t.queued = true; t.has_photo = true; t.mine_task = t.mine_task; } }
      if (e.a === 'finish') j.me_done = true;
    });
    j.done = j.tasks.filter((t) => t.done).length;
  }
  if (a === 'temps' && Array.isArray(j.equips)) items.filter((e) => e.a === 'temp_save' && e.site === site).forEach((e) => {
    const q = j.equips.find((x) => +x.id === +fv(e, 'equip_id')), v = parseFloat(String(fv(e, 'val')).replace(',', '.')); if (!q || isNaN(v)) return;
    const d = new Date(e.ts * 1000); q.last = { val: v, ok: v >= q.tmin && v <= q.tmax, at: String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'), queued: true };
  });
  return j;
}
let SYNC = false, NETOFF = false;
async function syncQueue() {
  if (SYNC || !navigator.onLine || !st.user || st.demo || st.as) return; SYNC = true; let sent = 0; const bad = [];
  try {
    const mine = (await OQ.all()).filter((e) => !e.un || e.un === st.user.name); if (!mine.length) return; renderOff();
    for (const e of mine) {
      const fd = new FormData(); e.arr.forEach(([k, v]) => (v && typeof v === 'object' && v.blob) ? fd.append(k, v.blob, v.name) : fd.append(k, v)); fd.set('queued_at', String(e.ts)); fd.set('qid', e.id);
      let r; try { const res = await fetch('api.php?a=' + e.a, { method: 'POST', body: fd, credentials: 'same-origin', headers: { 'X-EQ': '1' } }); r = await res.json(); } catch (x) { break; }
      if (r && r.ok) { await OQ.del(e.id); sent++; } else if (r && r.code === 'login') break; else { await OQ.del(e.id); bad.push((r && r.error) || 'refusée'); }
    }
  } catch (x) {} finally { SYNC = false; }
  renderOff();
  if (sent) { qToast('✅ ' + sent + ' action' + (sent > 1 ? 's' : '') + ' faite' + (sent > 1 ? 's' : '') + ' hors réseau envoyée' + (sent > 1 ? 's' : '')); if (!busy) { if (st.view === 'service') viewService(true); else if (st.view === 'temps') viewTemps(); } }
  if (bad.length) alert('⚠️ ' + bad.length + ' action' + (bad.length > 1 ? 's' : '') + ' faite' + (bad.length > 1 ? 's' : '') + ' hors réseau n\'a pas pu être enregistrée :\n' + bad.join('\n'));
}
function qToast(t) { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:calc(86px + env(safe-area-inset-bottom,0));z-index:98;background:#1d1a1c;border:1px solid #ffd34d;color:#fff;border-radius:14px;padding:10px 14px;font-weight:700;font-size:14px;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.5)'; d.textContent = t; document.body.appendChild(d); setTimeout(() => d.remove(), 4200); }
function offBanner(on) { NETOFF = !!on; renderOff(); }
async function renderOff() {
  let n = 0; try { n = await OQ.count(); } catch (e) {} let b = document.getElementById('offb');
  if (!NETOFF && !n) { if (b) b.remove(); return; }
  const s = n > 1 ? 's' : '', txt = NETOFF ? (n ? '📡 Pas de réseau · ' + n + ' action' + s + ' gardée' + s + ' sur ton téléphone, envoi automatique au retour du réseau' : '📡 Pas de réseau · continue normalement, tout est gardé sur ton téléphone et envoyé au retour du réseau') : '📤 Envoi de ' + n + ' action' + s + ' gardée' + s + '…';
  if (!b) { b = document.createElement('div'); b.id = 'offb'; document.body.appendChild(b); } b.textContent = txt; b.style.background = NETOFF ? '#b3261e' : '#c26a00';
}
addEventListener('online', () => { NETOFF = false; renderOff(); syncQueue(); }); addEventListener('offline', () => offBanner(true));
setInterval(syncQueue, 15000); document.addEventListener('visibilitychange', () => { if (!document.hidden) syncQueue(); }); setTimeout(syncQueue, 3000);
// réduit les photos (1280 px, JPEG) avant l'envoi : 3 photos de téléphone brutes peuvent dépasser la limite du serveur et ne rien enregistrer
// redresse l'éclairage : on divise par le fond (flou) pour blanchir le papier et garder l'encre
async function enhanceCanvas(o, f) {
  try {
    const cw = o.width, ch = o.height, og = o.getContext('2d', { willReadFrequently: true });
        const bw = Math.max(8, Math.round(cw / 24)), bh = Math.max(8, Math.round(ch / 24)), bc = document.createElement('canvas'); bc.width = bw; bc.height = bh;
    const bg = bc.getContext('2d', { willReadFrequently: true }); bg.filter = 'blur(2px)'; bg.drawImage(o, 0, 0, bw, bh); const bl = document.createElement('canvas'); bl.width = cw; bl.height = ch; const blg = bl.getContext('2d', { willReadFrequently: true }); blg.imageSmoothingEnabled = true; blg.drawImage(bc, 0, 0, cw, ch);
    const id = og.getImageData(0, 0, cw, ch), bd = blg.getImageData(0, 0, cw, ch).data, d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2], b = Math.max(40, 0.299 * bd[i] + 0.587 * bd[i + 1] + 0.114 * bd[i + 2]);
      let n = Math.min(255, v / b * 255 * 1.02); n = n > 200 ? 255 : 255 * Math.pow(n / 200, 1.6); d[i] = d[i + 1] = d[i + 2] = n;
    }
    og.putImageData(id, 0, 0);
    const blob = await new Promise((res) => o.toBlob(res, 'image/jpeg', 0.85));
    return blob ? new File([blob], 'scan.jpg', { type: 'image/jpeg', lastModified: Date.now() }) : f;
  } catch (e) { return f; }
}

// scanner « comme l'iPhone » : caméra en direct, cadre vert autour de la feuille, photo prise toute seule quand l'image est stable
async function scanLive() {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) return 'fallback';
  let stream; try { stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } }, audio: false }); } catch (e) { return 'fallback'; }
  return new Promise((resolve) => {
    const o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;z-index:92;background:#000;display:flex;flex-direction:column;color:#fff';
    o.innerHTML = `<div style="position:relative;flex:1;min-height:0"><video playsinline muted autoplay style="position:absolute;inset:0;width:100%;height:100%;object-fit:contain"></video><canvas style="position:absolute;inset:0;width:100%;height:100%;pointer-events:none"></canvas></div>
      <div style="padding:14px 16px max(16px,env(safe-area-inset-bottom));text-align:center;background:#121113"><div id="slt" style="font-weight:700;margin-bottom:10px">Pose la feuille à plat et cadre-la en entier</div><div class="row" style="justify-content:center;gap:12px"><button class="btn ghost" id="slx">Annuler</button><button class="btn" id="slc">📸 Prendre maintenant</button></div></div>`;
    document.body.appendChild(o);
    const v = o.querySelector('video'), cv = o.querySelector('canvas'), txt = o.querySelector('#slt'); v.srcObject = stream; v.muted = true; v.play().catch(() => {});
    const sm = document.createElement('canvas'), sg = sm.getContext('2d', { willReadFrequently: true });
    let timer = 0, prev = null, stable = 0, done = false, miss = 0;
    const finish = (r) => { if (done) return; done = true; clearInterval(timer); stream.getTracks().forEach((t) => t.stop()); o.remove(); resolve(r); };
    const detect = () => { // cherche la plus grande zone claire (la feuille) et ses 4 coins
      const vw = v.videoWidth, vh = v.videoHeight; if (!vw) return null;
      const w = 160, h = Math.max(8, Math.round(160 * vh / vw)); sm.width = w; sm.height = h; sg.drawImage(v, 0, 0, w, h);
      const d = sg.getImageData(0, 0, w, h).data, n = w * h, L = new Float32Array(n), hist = new Array(256).fill(0);
      const Sat = new Float32Array(n); for (let i = 0; i < n; i++) { const R = d[i * 4], G = d[i * 4 + 1], B = d[i * 4 + 2]; L[i] = 0.299 * R + 0.587 * G + 0.114 * B; Sat[i] = (Math.max(R, G, B) - Math.min(R, G, B)) / (Math.max(R, G, B) + 1); hist[Math.round(L[i])]++; }
      let sB = 0; for (let t = 0; t < 256; t++) sB += t * hist[t]; let wB = 0, sumB = 0, best = 0, th = 128;
      for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = n - wB; if (!wF) break; sumB += t * hist[t]; const mB = sumB / wB, mF = (sB - sumB) / wF, vv = wB * wF * (mB - mF) ** 2; if (vv > best) { best = vv; th = t; } }
      const lab = new Int32Array(n); let bestC = 0, bestId = 0, id = 0; const st = [];
      for (let s0 = 0; s0 < n; s0++) {
        if (lab[s0] || L[s0] <= th || Sat[s0] > 0.45) continue; id++; let cnt = 0; st.push(s0); lab[s0] = id;
        while (st.length) { const p = st.pop(); cnt++; const x = p % w, y = (p / w) | 0; for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && !lab[q] && L[q] > th && Sat[q] <= 0.45) { lab[q] = id; st.push(q); } }
        if (cnt > bestC) { bestC = cnt; bestId = id; }
      }
      if (bestC < n * 0.12 || bestC > n * 0.985) return null;
      let tl = null, tr = null, br = null, bl = null, a1 = 1e9, a2 = -1e9, b1 = -1e9, b2 = 1e9;
      for (let p = 0; p < n; p++) { if (lab[p] !== bestId) continue; const x = p % w, y = (p / w) | 0, sA = x + y, dA = x - y; if (sA < a1) { a1 = sA; tl = [x, y]; } if (sA > a2) { a2 = sA; br = [x, y]; } if (dA > b1) { b1 = dA; tr = [x, y]; } if (dA < b2) { b2 = dA; bl = [x, y]; } }
      const q = [tl, tr, br, bl].map((p) => [p[0] / w, p[1] / h]);
      const area = Math.abs((q[0][0] * q[1][1] - q[1][0] * q[0][1]) + (q[1][0] * q[2][1] - q[2][0] * q[1][1]) + (q[2][0] * q[3][1] - q[3][0] * q[2][1]) + (q[3][0] * q[0][1] - q[0][0] * q[3][1])) / 2;
      if (area * n < bestC * 0.6 || area < 0.1) return null; // forme pas assez « rectangulaire » ou trop petite
      return q;
    };
    const draw = (q, prog) => {
      const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1; cv.width = r.width * dpr; cv.height = r.height * dpr; const g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, r.width, r.height);
      if (!q) return; const vw = v.videoWidth, vh = v.videoHeight, k = Math.min(r.width / vw, r.height / vh), ox = (r.width - vw * k) / 2, oy = (r.height - vh * k) / 2;
      g.beginPath(); q.forEach((p, i) => { const X = ox + p[0] * vw * k, Y = oy + p[1] * vh * k; i ? g.lineTo(X, Y) : g.moveTo(X, Y); }); g.closePath();
      g.fillStyle = 'rgba(47,191,104,' + (0.15 + 0.25 * prog) + ')'; g.fill(); g.lineWidth = 4; g.strokeStyle = prog > 0.5 ? '#2fbf68' : '#ff6a26'; g.stroke();
    };
    const review = async (fp) => { // aperçu du scan : on garde ou on recommence (comme sur iPhone)
      clearInterval(timer); const f = await fp; if (done) return; const url = URL.createObjectURL(f), box = document.createElement('div');
      box.style.cssText = 'position:absolute;inset:0;background:#111;display:flex;align-items:center;justify-content:center';
      box.innerHTML = '<img src="' + url + '" style="max-width:100%;max-height:100%;object-fit:contain">'; v.parentNode.appendChild(box);
      txt.textContent = 'Le scan est bon ?'; const bar = o.querySelector('.row'); bar.innerHTML = '<button class="btn ghost" id="slr">Reprendre</button><button class="btn" id="slu">✅ Utiliser ce scan</button>';
      bar.querySelector('#slu').onclick = () => finish(f);
      bar.querySelector('#slr').onclick = () => { box.remove(); URL.revokeObjectURL(url); bar.innerHTML = '<button class="btn ghost" id="slx">Annuler</button><button class="btn" id="slc">📸 Prendre maintenant</button>'; bar.querySelector('#slx').onclick = () => finish(null); bar.querySelector('#slc').onclick = () => { txt.textContent = 'Scan…'; grab(prev); }; prev = null; stable = 0; miss = 0; timer = setInterval(tick, 170); };
    };
    const grab = (q) => { // image en pleine résolution, redressée sur les 4 coins puis éclaircie
      const vw = v.videoWidth, vh = v.videoHeight, fc = document.createElement('canvas'); fc.width = vw; fc.height = vh; const fg = fc.getContext('2d', { willReadFrequently: true }); fg.drawImage(v, 0, 0, vw, vh);
      if (!q) return fc.toBlob((b) => review(scanDoc(new File([b], 'p.jpg', { type: 'image/jpeg', lastModified: Date.now() }))), 'image/jpeg', 0.92);
      const P = q.map((p) => [p[0] * vw, p[1] * vh]), dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
      const wpx = (dist(P[0], P[1]) + dist(P[3], P[2])) / 2, hpx = (dist(P[0], P[3]) + dist(P[1], P[2])) / 2, kk = Math.min(1, 1600 / Math.max(wpx, hpx)), W = Math.max(50, Math.round(wpx * kk)), H = Math.max(50, Math.round(hpx * kk));
      const [x0, y0] = P[0], [x1, y1] = P[1], [x2, y2] = P[2], [x3, y3] = P[3], dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3, den = dx1 * dy2 - dx2 * dy1;
      const gg = (dx3 || dy3) && den ? (dx3 * dy2 - dx2 * dy3) / den : 0, hh = (dx3 || dy3) && den ? (dx1 * dy3 - dx3 * dy1) / den : 0;
      const A = x1 - x0 + gg * x1, B = x3 - x0 + hh * x3, C = x0, D = y1 - y0 + gg * y1, E = y3 - y0 + hh * y3, F = y0;
      const src = fg.getImageData(0, 0, vw, vh).data, oc = document.createElement('canvas'); oc.width = W; oc.height = H; const og = oc.getContext('2d', { willReadFrequently: true }), out = og.createImageData(W, H), od = out.data;
      for (let j = 0; j < H; j++) { const vv = j / (H - 1); for (let i = 0; i < W; i++) { const u = i / (W - 1), z = gg * u + hh * vv + 1, sx = (A * u + B * vv + C) / z, sy = (D * u + E * vv + F) / z, ix = Math.max(0, Math.min(vw - 2, Math.floor(sx))), iy = Math.max(0, Math.min(vh - 2, Math.floor(sy))), fx = Math.min(1, Math.max(0, sx - ix)), fy = Math.min(1, Math.max(0, sy - iy)), p0 = (iy * vw + ix) * 4, p1 = p0 + 4, p2 = p0 + vw * 4, p3 = p2 + 4, o4 = (j * W + i) * 4;
        for (let c = 0; c < 3; c++) od[o4 + c] = src[p0 + c] * (1 - fx) * (1 - fy) + src[p1 + c] * fx * (1 - fy) + src[p2 + c] * (1 - fx) * fy + src[p3 + c] * fx * fy; od[o4 + 3] = 255; } }
      og.putImageData(out, 0, 0); review(enhanceCanvas(oc, new File([], 'x.jpg')));
    };
    o.querySelector('#slx').onclick = () => finish(null);
    o.querySelector('#slc').onclick = () => { txt.textContent = 'Scan…'; grab(prev); };
    const tick = () => {
      if (done) return; let q = detect();
      if (!q) { if (++miss > 2) { prev = null; stable = 0; draw(null, 0); txt.textContent = miss > 30 ? 'Pose la feuille sur un fond plus foncé, ou appuie sur « Prendre maintenant »' : 'Pose la feuille à plat et cadre-la en entier'; } return; }
      const move = prev ? Math.max(...q.map((p, i) => Math.hypot(p[0] - prev[i][0], p[1] - prev[i][1]))) : 1;
      stable = move < 0.05 ? stable + 1 : 0; const sq = prev && move < 0.12 ? q.map((p, i) => [prev[i][0] * 0.5 + p[0] * 0.5, prev[i][1] * 0.5 + p[1] * 0.5]) : q; prev = sq; draw(sq, Math.min(1, stable / 5)); q = sq; miss = 0;
      txt.textContent = stable >= 2 ? 'Ne bouge plus… ' + Math.min(100, Math.round(stable / 5 * 100)) + ' %' : 'Feuille détectée, garde-la bien cadrée';
      if (stable >= 5) { txt.textContent = 'Scan…'; clearInterval(timer); if (navigator.vibrate) navigator.vibrate(30); grab(q); }
    };
    timer = setInterval(tick, 170);
  });
}

// scanner de document (bons de livraison) : recadre sur la feuille, supprime les ombres et blanchit le fond comme un vrai scanner
async function scanDoc(f) {
  try {
    let bmp; try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch (e) { bmp = null; }
    if (!bmp) bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(f); });
    const W0 = bmp.width || bmp.naturalWidth, H0 = bmp.height || bmp.naturalHeight, k = Math.min(1, 1600 / Math.max(W0, H0));
    const W = Math.round(W0 * k), H = Math.round(H0 * k);
    const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, W, H);
    // 1) repérer la feuille : zone claire sur un petit aperçu
    const sw = 120, sh = Math.max(8, Math.round(120 * H / W)), sc = document.createElement('canvas'); sc.width = sw; sc.height = sh;
    const sg = sc.getContext('2d', { willReadFrequently: true }); sg.drawImage(c, 0, 0, sw, sh); const sd = sg.getImageData(0, 0, sw, sh).data, L = new Float32Array(sw * sh); let mx = 0, sum = 0;
    for (let i = 0; i < sw * sh; i++) { L[i] = 0.299 * sd[i * 4] + 0.587 * sd[i * 4 + 1] + 0.114 * sd[i * 4 + 2]; sum += L[i]; if (L[i] > mx) mx = L[i]; }
    const hist = new Array(256).fill(0); for (let i = 0; i < L.length; i++) hist[Math.round(L[i])]++;
    let tot = L.length, sB = 0; for (let t = 0; t < 256; t++) sB += t * hist[t]; let wB = 0, sumB = 0, best = 0, th = 128; // seuil d'Otsu
    for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = tot - wB; if (!wF) break; sumB += t * hist[t]; const mB = sumB / wB, mF = (sB - sumB) / wF, v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; th = t; } }
    const rowOn = (y) => { let n = 0; for (let x = 0; x < sw; x++) if (L[y * sw + x] > th) n++; return n / sw > 0.35; };
    const colOn = (x) => { let n = 0; for (let y = 0; y < sh; y++) if (L[y * sw + x] > th) n++; return n / sh > 0.35; };
    let y0 = 0, y1 = sh - 1, x0 = 0, x1 = sw - 1; while (y0 < sh - 1 && !rowOn(y0)) y0++; while (y1 > y0 && !rowOn(y1)) y1--; while (x0 < sw - 1 && !colOn(x0)) x0++; while (x1 > x0 && !colOn(x1)) x1--;
    let cx = Math.max(0, Math.floor((x0 - 1) / sw * W)), cy = Math.max(0, Math.floor((y0 - 1) / sh * H)), cw = Math.min(W - cx, Math.ceil((x1 + 2) / sw * W) - cx), ch = Math.min(H - cy, Math.ceil((y1 + 2) / sh * H) - cy);
    if (cw < W * 0.35 || ch < H * 0.35) { cx = 0; cy = 0; cw = W; ch = H; } // détection douteuse : on garde toute l'image
    return enhanceCanvas(o, f);
  } catch (e) { return f; } // en cas de souci on garde la photo telle quelle
}
async function shrinkImg(f, maxPx, qual) {
  try {
    if (!f || !/^image\//.test(f.type || 'image/jpeg') || (!maxPx && f.size < 350000)) return f;
    let bmp; try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch (e) { bmp = null; }
    if (!bmp) { bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(f); }); }
    const w = bmp.width || bmp.naturalWidth, h = bmp.height || bmp.naturalHeight, k = Math.min(1, (maxPx || 1280) / Math.max(w, h));
    const c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const b = await new Promise((res) => c.toBlob(res, 'image/jpeg', qual || 0.8));
    return b && b.size < f.size ? new File([b], 'photo.jpg', { type: 'image/jpeg' }) : f;
  } catch (e) { return f; }
}
async function shrinkForm(fd) {
  let has = false; for (const [, v] of fd.entries()) if (v instanceof File) { has = true; break; }
  if (!has) return fd;
  const out = new FormData();
  for (const [k, v] of fd.entries()) out.append(k, v instanceof File ? await shrinkImg(v) : v);
  return out;
}
// gère les réponses « connexion requise » et « accès fermé » ; retourne true si l'écran a changé
function guard(j) {
  if (j && j.code === 'login') { st.user = null; viewLogin(); return true; }
  if (j && j.code === 'closed') { stopPoll(); viewClosed(j.hours || st.hours); return true; }
  return false;
}
function stopPoll() { clearInterval(st.timer); st.timer = null; }
function head(chip) {
  return `${st.act ? `<div class="banner" style="border-color:var(--or);margin-bottom:10px;display:flex;align-items:center;gap:10px"><span class="grow">✋ Tu agis à la place de <b>${esc(st.act)}</b><br><small class="mut">tout ce que tu fais est enregistré à son nom</small></span><button class="btn ghost small" onclick="asPicker()">Changer</button><button class="btn small" data-vas="1">Quitter</button></div>` : ''}${st.as ? `<div class="banner" style="border-color:var(--gold);margin-bottom:10px;display:flex;align-items:center;gap:10px"><span class="grow">👁️ Tu vois l'appli comme <b>${esc(st.as)}</b> (lecture seule)<br><small class="mut" id="asw">connexion à son écran…</small></span><button class="btn ghost small" onclick="asPicker()">Changer</button><button class="btn small" data-vas="1">Quitter</button></div>` : ''}<div class="top"><img class="logo" src="assets/logo.svg" alt="Pizza Mudio">${chip ? (Object.values(st.sites || {}).some((x) => x.name === chip) && st.user && !st.demo ? `<button class="chip" data-sw="1" style="border:0;cursor:pointer" aria-label="Changer de pizzeria">${esc(chip)} ▾</button>` : `<span class="chip">${esc(chip)}</span>`) : ''}</div>`;
}
// un clic sur le nom de la pizzeria en haut propose de changer de pizzeria
document.addEventListener('click', async (e) => { // « voir comme » (gérant uniquement)
  const a = e.target.closest && e.target.closest('[data-as]'); if (a) { e.preventDefault(); const r = await api('view_as', { body: { id: +a.dataset.as } }); if (r.ok) location.href = '/'; else alert(r.error); return; }
  const q = e.target.closest && e.target.closest('[data-vas]'); if (q) { await api('view_as_stop', { body: {} }); location.href = '/admin.html'; }
});
document.addEventListener('click', (e) => {
  const b = e.target.closest && e.target.closest('[data-sw]'); if (!b || busy || document.getElementById('swp')) return;
  const o = document.createElement('div'); o.id = 'swp'; o.style.cssText = 'position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;padding:24px';
  o.innerHTML = `<div class="card stack" style="max-width:360px;width:100%;padding:22px"><h2 style="margin:0;text-align:center">Tu es à quelle pizzeria ?</h2>${Object.entries(st.sites).map(([k, x]) => `<button class="site" data-k="${esc(k)}" style="${k === st.site ? 'outline:2px solid var(--or)' : ''}"><b>${esc(x.name)}</b><span>${esc(x.place)}${k === st.site ? ' · ici' : ''}</span></button>`).join('')}${st.demo || st.as ? '' : '<button class="btn ghost small" id="swd">🧪 Mode essai : tester l\'appli</button>'}<button class="btn ghost" id="swx">Annuler</button></div>`;
  document.body.appendChild(o);
  o.onclick = (ev) => { if (ev.target === o || ev.target.id === 'swx') o.remove(); };
  const sd = o.querySelector('#swd'); if (sd) sd.onclick = () => { o.remove(); startDemo(); };
  o.querySelectorAll('.site').forEach((x) => x.onclick = () => { o.remove(); if (x.dataset.k === st.site) return; st.site = x.dataset.k; localStorage.setItem('site', st.site); try { sessionStorage.setItem('pc', '1'); } catch (e) {} st.svcShown = ''; viewService(); });
});
function lastWordOrange(t) { const w = t.split(' '); const l = w.pop(); return (w.length ? esc(w.join(' ')) + ' ' : '') + `<em>${esc(l)}</em>`; }

let skipPush = false;
const b64 = (s) => { const p = '='.repeat((4 - s.length % 4) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from([...r].map((c) => c.charCodeAt(0))); };
async function enablePush() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) return { ok: false, msg: 'Ce navigateur ne gère pas les notifications. Ouvre le site dans Chrome ou Safari, et sur iPhone ajoute-le d\'abord à l\'écran d\'accueil.' };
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
  stopPoll();
  const ios = /iphone|ipad/i.test(navigator.userAgent), standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone;
  app.innerHTML = `<div class="enter"><img class="logo big" src="assets/logo.svg" alt="Pizza Mudio"><div class="eyebrow">${IC.flame}<span>Équipe · Clôture et hygiène</span></div>
    <h1>Active les <em>notifications</em></h1>
    <p class="mut">Pour recevoir les informations du service, tu dois activer les notifications. Cette étape est obligatoire pour continuer.</p>
    ${ios && !standalone ? '<div class="banner"><b>iPhone :</b> ouvre ce site dans Safari, touche Partager puis « Sur l\'écran d\'accueil », ouvre l\'icône créée, puis reviens ici.</div>' : ''}
    <div class="err" id="er"></div><button class="btn full" id="pg" style="margin-top:14px">Activer les notifications</button>
    <button class="btn ghost full" id="pq" style="margin-top:10px">Quitter</button>${st.user && st.user.role === 'admin' ? '<button class="btn ghost full" id="ps" style="margin-top:10px">Passer cette fois (gérant)</button>' : ''}</div>`;
  $('#pg').onclick = async () => { $('#er').textContent = ''; $('#pg').disabled = true; let r; try { r = await enablePush(); } catch (e) { r = { ok: false, msg: 'Impossible d\'activer : ' + e.message }; } $('#pg').disabled = false; if (r.ok) init(); else $('#er').textContent = r.msg; };
  $('#pq').onclick = logout;
  const ps = $('#ps'); if (ps) ps.onclick = () => { skipPush = true; init(); };
}
async function init() {
  const inv = new URLSearchParams(location.search).get('invite');
  if (inv) return viewInvite(inv);
  const s = await api('state');
  if (!s.ok) { app.innerHTML = `<p class="err">${esc(s.error)}</p>`; return; }
  if (window.splashEnd) await splashEnd(); // l'écran de démarrage atteint 100 % avant de laisser la place
  Object.assign(st, { as: s.as || '', act: s.act || '', school: !!s.school, planned: s.planned, user: s.user, sites: s.sites, actions: s.actions, hours: s.hours, access: s.access, tour: !!s.tour });
  if (!st.user) return viewLogin();
  if (!s.access) return viewClosed(s.hours);
  if (!st.as && !st.act && !(st.user.role === 'admin' && skipPush) && !(await pushReady())) return pushGate(); // en « voir comme », aucune obligation (notifications, etc.)
  route();
}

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
function route() {
  asFab(!!(st.user && st.user.role === 'admin' && !st.as));
  if (/[?&]pick=1/.test(location.search)) { history.replaceState(null, '', '/'); st.site = ''; }
  let sch = null; try { sch = sessionStorage.getItem('sch'); } catch (e) {}
  if (st.user && st.user.role === 'staff' && st.school && !st.demo && !st.as && sch !== '1') return viewSchool(sch === '0');
  let ok = true; try { ok = !!sessionStorage.getItem('pc'); } catch (e) {}
  if (!st.sites[st.site] || (st.user && st.user.role === 'staff' && !ok && !st.demo && !st.as)) viewSites(); else viewService(); // l'employé confirme sa pizzeria à chaque ouverture
  if (st.tour && !st.as && !st.act) showTour();
}

// ---------- connexion ----------
function viewLogin(msg = '') {
  stopPoll(); st.view = 'login'; asFab(false);
  app.innerHTML = `<div class="floaty" aria-hidden="true">${['🍕', '🔥', '🍅', '🧀', '🍕', '🌿'].map((e, i) => `<span style="--x:${8 + i * 17}%;--d:${6 + (i % 3) * 2}s;--s:${0.7 + (i % 3) * 0.3};animation-delay:${-i * 1.7}s">${e}</span>`).join('')}</div><div class="enter">
    <img class="logo big" src="assets/logo.svg" alt="Pizza Mudio">
    <div class="eyebrow">${IC.flame}<span>Équipe · Clôture et hygiène</span></div>
    <h1>${lastWordOrange('Prêt pour le service ?').replace('<em>?</em>', '?')}</h1>
    <form id="f" class="stack" style="margin-top:22px" autocomplete="on">
      <div><label for="em">E-mail</label><input id="em" type="email" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" inputmode="email" required></div>
      <div><label for="pw">Mot de passe</label><input id="pw" type="password" autocomplete="current-password" required></div>
      <label class="chk"><input type="checkbox" id="rm" checked> Rester connecté</label><label class="chk"><input type="checkbox" id="se" checked> Se souvenir de mon e-mail</label>
      <div class="err" id="er">${esc(msg)}</div>
      <button class="btn full" id="go">Se connecter</button>
    </form>
    <p class="mut" style="text-align:center;font-size:13px">Accès sur invitation du gérant uniquement. Utilise l'e-mail de ton invitation. Mot de passe oublié ? Demande une nouvelle invitation à ton responsable.</p>
    ${/FBAN|FBAV|Messenger|Instagram|Line\//i.test(navigator.userAgent) ? '<div class="banner"><b>Astuce :</b> tu es dans le navigateur de Messenger. Ouvre le site dans Chrome ou Safari (menu ⋮ puis « Ouvrir dans le navigateur ») pour rester connecté.</div>' : ''}</div>`;
  try { const m = localStorage.getItem('pm_email'); if (m) { $('#em').value = m; $('#pw').focus(); } } catch (e) {}
  $('#f').onsubmit = async (e) => {
    e.preventDefault(); $('#go').disabled = true;
    const j = await api('login', { body: { email: $('#em').value, password: $('#pw').value, remember: $('#rm').checked ? 1 : 0 } }); try { if ($('#se').checked) localStorage.setItem('pm_email', $('#em').value.trim()); else localStorage.removeItem('pm_email'); } catch (e) {}
    $('#go').disabled = false;
    if (!j.ok) { $('#er').textContent = j.error + (j.hours ? ' ' + j.hours : ''); return; }
    const chk = await api('state');
    if (!chk || !chk.user) { $('#er').textContent = 'Ce navigateur ne garde pas la connexion. Ouvre le site dans Chrome ou Safari (menu ⋮ puis « Ouvrir dans le navigateur »).'; return; }
    init();
  };
}
function viewInvite(token) {
  app.innerHTML = `<div class="enter"><img class="logo big" src="assets/logo.svg" alt="Pizza Mudio"><p class="mut" id="who">Vérification du lien…</p></div>`;
  api('invite_info', { q: { token } }).then((j) => {
    if (!j.ok) { app.innerHTML = `<div class="enter">${head()}<h1>Ce lien a <em>déjà servi</em></h1><p class="mut">Si tu as déjà créé ton mot de passe, ton compte existe : connecte-toi avec ton e-mail et ce mot de passe. Sinon, demande une nouvelle invitation à ton responsable.</p><button class="btn full" id="gl" style="margin-top:10px">Me connecter</button></div>`; $('#gl').onclick = () => { history.replaceState(null, '', '/'); init(); }; return; }
    app.innerHTML = `<div class="enter"><img class="logo big" src="assets/logo.svg" alt="Pizza Mudio">
      <div class="eyebrow">${IC.flame}<span>Bienvenue ${esc(j.name)}</span></div><h1>Crée ton <em>accès</em></h1>
      <form id="f" class="stack" style="margin-top:22px"><div><label>E-mail</label><input value="${esc(j.email)}" disabled></div>
      <div><label for="pw">Choisis un mot de passe (8 caractères minimum)</label><div class="row"><input id="pw" class="grow" type="password" autocomplete="new-password" autocapitalize="none" autocorrect="off" minlength="8" required><button type="button" class="btn ghost small" id="eye" aria-label="Afficher le mot de passe">👁</button></div></div>
      <div class="err" id="er"></div><button class="btn full">Créer mon compte</button></form>
      ${/FBAN|FBAV|Messenger|Instagram|WhatsApp|Line\//i.test(navigator.userAgent) ? '<div class="banner" style="margin-top:12px"><b>Astuce :</b> tu es dans le navigateur de WhatsApp ou Messenger. Ouvre ce lien dans Safari (iPhone) ou Chrome (Android) : menu ⋯ ou ⋮ puis « Ouvrir dans le navigateur ». Sinon tu devras te reconnecter souvent.</div>' : ''}</div>`;
    $('#eye').onclick = () => { const i = $('#pw'); i.type = i.type === 'password' ? 'text' : 'password'; };
    $('#f').onsubmit = async (e) => {
      e.preventDefault();
      const r = await api('accept_invite', { body: { token, password: $('#pw').value } });
      if (!r.ok) { $('#er').textContent = r.error; return; }
      try { localStorage.setItem('pm_email', r.email || j.email); } catch (e2) {}
      history.replaceState(null, '', '/'); init();
    };
  });
}
function viewClosed(hours) {
  stopPoll(); st.view = 'closed';
  app.innerHTML = `<div class="enter">${head()}<div class="eyebrow">${IC.flame}<span>Accès fermé</span></div>
    <h1>Reviens à l'heure du <em>service</em></h1>
    <p class="mut">L'application n'est ouverte que pendant les heures de service.</p>
    <div class="banner">${esc(hours || st.hours)}</div>
    <div class="stack" style="margin-top:18px"><button class="btn" id="pl">Voir mon planning</button>${st.as ? '' : '<button class="btn ghost" id="td">🧪 Mode essai : tester l\'appli</button>'}<button class="btn ghost" id="re">Réessayer</button>${st.as ? '' : '<button class="btn ghost" id="lo">Me déconnecter</button>'}</div></div>`;
  $('#re').onclick = init; $('#pl').onclick = () => viewPlanning(); if ($('#lo')) $('#lo').onclick = logout; if ($('#td')) $('#td').onclick = startDemo;
  if (st.tour) showTour();
}
async function logout() { if (st.demo) return exitDemo(); stopPoll(); try { Object.keys(localStorage).filter((k) => k.startsWith('oc:')).forEach((k) => localStorage.removeItem(k)); } catch (e) {} await api('logout', { body: {} }); st.user = null; viewLogin(); }

// ---------- choix de la pizzeria ----------
// jour d'école au planning : on vérifie si la personne est quand même en entreprise
function viewSchool(no) {
  stopPoll(); st.view = 'school';
  app.innerHTML = `<div class="enter">${head()}<div style="font-size:56px;text-align:center;margin-top:10px">${no ? '📚' : '🎒'}</div>
    <h1 style="text-align:center">${no ? 'Bonne journée à <em>l\'école</em> !' : 'Tu n\'as pas <em>école</em> ?'}</h1>
    <p class="mut" style="text-align:center">${no ? 'Tu n\'as rien à faire dans l\'appli aujourd\'hui.' : 'Ton planning indique que tu es à l\'école. Tu es bien en entreprise aujourd\'hui ?'}</p>
    <div class="stack" style="margin-top:22px">${no ? '<button class="btn" id="sy">Finalement, je suis en entreprise</button>' : '<button class="btn ok" id="sy">Oui, je suis en entreprise</button><button class="btn ghost" id="sn">Non, je suis à l\'école</button>'}</div></div>`;
  $('#sy').onclick = () => { try { sessionStorage.setItem('sch', '1'); } catch (e) {} viewSites(); };
  const n = $('#sn'); if (n) n.onclick = () => { try { sessionStorage.setItem('sch', '0'); } catch (e) {} viewSchool(true); };
}
function viewSites() {
  stopPoll(); st.view = 'sites';
  const hr = new Date().getHours();
  app.innerHTML = `<div class="enter">${head()}<div class="eyebrow">${IC.flame}<span>Bonjour ${esc(st.user.name)}</span></div>
    <h1>Où es-tu ce <em>${hr < 16 ? 'midi' : 'soir'} ?</em></h1>
    <p class="mut" style="margin:6px 2px 0">Confirme ta pizzeria pour commencer.</p>
    <div class="stack" style="margin-top:22px">${Object.entries(st.sites).map(([k, s]) => `<button class="site" data-k="${esc(k)}" style="${st.site === k ? 'outline:2px solid var(--or)' : ''}"><b>${esc(s.name)}</b><span>${esc(s.place)}${st.site === k ? ' · ✓ ton dernier choix' : ''}${st.planned === k ? ' · 📅 prévu au planning' : ''}</span></button>`).join('')}</div>
    <p class="mut" style="font-size:13px">Tu pourras changer de pizzeria à tout moment.</p>
    ${st.user.role === 'admin' ? '<a class="btn ghost" href="admin.html" style="margin-top:8px">Ouvrir la gestion</a>' : st.user.role === 'manager' ? '<a class="btn ghost" href="admin.html" style="margin-top:8px">Vérifier les fins de service</a>' : ''}
    <div class="spacer"></div><button class="btn ghost small" id="td">🧪 Mode essai : je teste l'appli</button><button class="btn ghost small" id="tr">Revoir le tutoriel</button><button class="btn ghost small" id="lo">Me déconnecter</button></div>`;
  $('#tr').onclick = () => showTour(true); $('#td').onclick = startDemo;
  app.querySelectorAll('.site').forEach((b) => b.onclick = () => { st.site = b.dataset.k; localStorage.setItem('site', st.site); try { sessionStorage.setItem('pc', '1'); } catch (e) {} viewService(); });
  $('#lo').onclick = logout;
}

// ---------- service ----------
function nav(on) {
  return `<div class="nav"><button data-n="service" class="${on === 'service' ? 'on' : ''}">Service</button>${st.user && st.user.tacc ? `<button data-n="temps" class="${on === 'temps' ? 'on' : ''}">Temp.</button>` : ''}<button data-n="recep" class="${on === 'recep' ? 'on' : ''}">Livraison</button><button data-n="plan" class="${on === 'plan' ? 'on' : ''}">Planning</button><button data-n="suivi" class="${on === 'suivi' ? 'on' : ''}">Mon suivi</button><button data-n="inv" class="${on === 'inv' ? 'on' : ''}">Inventaire</button><button data-n="detente" class="${on === 'detente' ? 'on' : ''}">Détente 🎮</button>${st.user && ['admin', 'manager'].includes(st.user.role) && !st.as ? `<button data-n="gestion">${st.user.role === 'admin' ? 'Gestion' : 'Vérifier'}</button>` : ''}<button data-n="out">Quitter</button></div>`;
}
function bindNav() {
  app.querySelectorAll('.nav button').forEach((b) => b.onclick = () => {
    const n = b.dataset.n;
    if (n === 'service') viewService(); else if (n === 'temps') viewTemps(); else if (n === 'recep') viewRecep(); else if (n === 'plan') viewPlanning(); else if (n === 'suivi') viewSuivi(); else if (n === 'inv') viewInventaire(); else if (n === 'detente') viewDetente(); else if (n === 'sites') viewSites(); else if (n === 'gestion') location.href = 'admin.html'; else logout();
  });
}
async function viewService(silent) {
  st.view = 'service';
  if (!silent) { app.innerHTML = `<div class="enter">${head(st.sites[st.site].name)}<p class="mut">Chargement…</p></div>`; }
  const j = await api('service', { q: { site: st.site } });
  if (st.view !== 'service') return;
  if (guard(j)) return;
  if (!j.ok) { app.innerHTML = `<div>${head()}<p class="err">${esc(j.error)}</p><button class="btn" onclick="viewService()">Réessayer</button></div>`; return; }
  D = j;
  if (!silent && !D.closed && st.user && st.user.tacc && (D.temps_missing || []).length && D.done === 0 && st.tgo !== st.site + D.svc) { st.tgo = st.site + D.svc; return viewTemps(); } // début de service : les températures d'abord
  renderService();
  if (!st.timer) {
    st.pl = ''; st.pn = 0;
    st.timer = setInterval(async () => {
      if (st.view !== 'service' || busy || document.hidden || st.demo) return;
      const busyUi = !!document.getElementById('ph2') || !!document.querySelector('.sheet');
      st.pn++;
      const pj = await api('pulse', { q: { site: st.site } });
      if (st.view !== 'service' || busy || !pj || !pj.ok) return;
      const changed = st.pl && pj.h !== st.pl; st.pl = pj.h;
      if ((changed || st.pn % 10 === 0) && !busyUi) viewService(true); // changement détecté, ou rafraîchissement complet de sécurité toutes les ~30 s
    }, 3000);
  }
}
function renderService() {
  const firstIn = st.svcShown !== st.site + D.svc; st.svcShown = st.site + D.svc; const fresh = st.fresh; st.fresh = 0;
  const total = D.tasks.length, pct = total ? Math.round(D.done / total * 100) : 0, tm = (D.temps_missing || []).length, rem = total - D.done, canFin = (D.mine || 0) > 0 && !tm;
  const rowT = (t, i) => `
      <div class="task ${t.done ? 'done' : ''} ${t.id === fresh ? 'fresh' : ''}" style="${firstIn ? '--i:' + Math.min(i, 12) : ''}">
        <button class="row grow main" data-i="${i}" style="background:none;border:0;text-align:left;padding:0;min-height:48px;${t.locked ? 'opacity:.6' : ''}" ${D.closed || t.locked || (RO() && !OWN(t)) ? 'disabled' : ''}>
          <span class="box">${t.done ? IC.check : ''}</span>
          <span class="grow"><b>${esc(t.title)}</b><small class="${t.photo_req && !t.done ? 'photo' : ''}">${t.done ? 'Fait par ' + esc(t.by) + (t.queued ? ' · 📡 en attente d\'envoi' : '') + (t.none_ok && t.done && !t.has_photo && !D.closed && !RO() ? ' · touche pour ajouter une photo' : '') + (t.rv === 'pending' ? ' · ⏳ Demande à ton responsable si c\'est bon' : '') : t.locked ? (t.only ? '🔒 Réservé à ' + esc(t.only) : '🔒 Pas dans ta mission') : (t.assignee && !t.mine_task) ? '👤 ' + (D.assign ? 'Tâche de ' : '') + esc(t.assignee) : t.photos_needed > 1 ? t.photos_needed + ' photos obligatoires' : t.photo_req ? 'Photo obligatoire' : 'À faire'}</small></span>
        </button>
        ${t.photo_req && !t.done && !D.closed && !t.locked && (!RO() || OWN(t)) ? `<button class="icon on" data-p="${i}" aria-label="Prendre la photo">${IC.cam}</button>` : ''}
        ${t.passable && !t.done && !D.closed && !RO() ? `<button class="icon bare" data-x="${i}" aria-label="Passer à un collègue" title="Passer à un collègue" style="font-size:20px">🔄</button>` : ''}
        ${t.postp && !t.done && !D.closed && !t.locked && !RO() ? `<button class="icon bare" data-r="${i}" aria-label="Reporter cette tâche" title="Reporter" style="font-size:20px">⏭️</button>` : ''}
        ${t.info ? `<button class="icon bare" data-n="${i}" aria-label="Infos">${IC.info}</button>` : ''}
      </div>`;
  const calm = !D.closed && !D.readonly && !RO() && total > 0 && pct >= 35; // écran de plus en plus épuré
  const allDone = !D.closed && total > 0 && rem === 0, hideDone = calm && !st.showDone;
  const nDone = D.tasks.filter((t) => t.done).length;
  const myLeft = D.tasks.filter((t) => !t.done && !(D.assign && t.assignee && !t.mine_task)).length;
  const oth = D.tasks.filter((t) => D.assign && t.assignee && !t.mine_task), mineTot = D.tasks.filter((t) => t.mine_task).length, nOth = new Set(oth.map((t) => t.assignee)).size;
  const lightLoad = !!(st.user && st.user.tacc && D.assign && !D.closed && !D.readonly && !RO() && nOth && oth.some((t) => !t.done) && mineTot < oth.length / nOth); // Sanah, Chloé, Fabiola… : moins de tâches que les autres
  const helpMode = !D.closed && !D.readonly && !RO() && rem > 0 && total > 0 && (D.me_done || (D.assign && myLeft === 0));
  const mineIdx = [], otherIdx = [];
  D.tasks.forEach((t, i) => { if (hideDone && t.done) return; (D.assign && t.assignee && !t.mine_task ? otherIdx : mineIdx).push(i); });
  const s = st.sites[st.site];
  const HTMLV = `<div>${head(s.name)}${D.caisses ? `<div class="banner" style="border-color:#ff5a4f;margin:8px 0"><b style="color:#ff7a70">🚨 Caisses à remettre à Manu</b><p style="margin:6px 0">Récupère et finalise les caisses, puis donne-les à Manu aujourd'hui.</p><button class="btn" id="csb">✅ Je les ai bien remises à Manu</button></div>` : ''}
    <div class="eyebrow">${IC.flame}<span>${esc(s.place)}</span></div>
    <h1>${lastWordOrange('Service du ' + D.svc)}</h1>
    <div class="bar ${pct === 100 ? 'full' : ''}" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><i style="width:${firstIn ? 0 : (st.prevPct ?? pct)}%" data-w="${pct}"></i></div>
    <p class="mut" style="margin:2px 4px 12px;font-weight:700">${D.done} / ${total} tâches</p>
    ${window.funMascot ? window.funMascot({ pct, rem, allDone, closed: D.closed, chrono: D.chrono, nDone }) : ''}
    ${window.noelTree ? window.noelTree(pct, allDone) : calm ? `<div style="display:flex;justify-content:center;margin:0 0 12px"><div class="sfl" style="--p:${pct};width:56px;height:68px"><img src="assets/flame.svg" class="dim" alt=""><img src="assets/flame.svg" class="hot" alt=""></div></div>` : ''}
    ${helpMode ? `<div class="helpc"><div class="hh">🦸</div><b>Tes tâches sont finies, bravo !</b><span>Il reste ${rem} tâche${rem > 1 ? 's' : ''} chez tes collègues.<br>Un vrai pro donne un coup de main 💛</span><button class="btn helpb" id="hlp">🤝 Je vais aider un collègue</button></div>` : ''}
    ${lightLoad && !helpMode ? `<div class="banner" style="border-color:var(--ok);margin-bottom:10px"><b style="color:var(--ok)">💪 Tu as moins de tâches que tes collègues</b><br>Tu n'as pas beaucoup à faire : pense à aider un collègue, ça fait avancer toute l'équipe.<br><button class="btn small" id="hlp" style="margin-top:10px">🤝 Voir qui je peux aider</button></div>` : ''}
    ${allDone ? `<div class="banner" style="border-color:var(--ok);text-align:center"><b style="color:var(--ok);font-size:20px">Service terminé, bravo ! 🍕</b><br>Merci à toute l'équipe.<br><button class="btn small ghost" id="sd" style="margin-top:10px">${st.showDone ? 'Masquer ce que j\'ai fait' : 'Voir ce que j\'ai fait'}</button></div>` : ''}
    ${!D.closed && (D.temps_missing || []).length ? `<div class="banner" style="border-color:var(--bad)"><b style="color:var(--bad)">🌡️ Relevés de températures : à faire dès le début du service</b><br>Il manque : ${esc(D.temps_missing.join(', '))}.<br><button class="btn small" id="gt" style="margin-top:10px">Faire les relevés</button></div>` : ''}
    ${calm ? '' : motiv()}
    ${D.payback && !D.closed ? `<div class="banner" style="border-color:var(--ok);margin-bottom:10px"><b style="color:var(--ok)">🤝 ${esc(D.payback.name)} t'aide souvent !</b><br>Aide-le ${D.svc === 'midi' ? 'ce midi' : 'ce soir'} sur « ${esc(D.payback.title)} » à sa place, pour lui rendre la pareille.<br><button class="btn small" id="pb" style="margin-top:10px">Je l'aide sur cette tâche</button></div>` : ''}
    ${D.board && !D.closed ? `<${calm ? 'details' : 'div'} class="banner" style="margin-bottom:10px;border-color:var(--gold)">${calm ? '<summary style="cursor:pointer"><b style="color:var(--gold)">🤝 Aider un collègue · 👥 En direct</b></summary>' : '<b style="color:var(--gold)">👥 En direct</b>'}${D.board.length ? D.board.map((b) => {
      const adm = st.user && st.user.role === 'admin' && !st.as, nd = b.fin + b.did, nl = b.left.length, tot = nd + nl, fini = b.here && tot > 0 && nl === 0;
      const site = b.here ? `<span class="chip" style="font-size:11px;padding:2px 8px;background:${b.wk === 'LDB' ? '#3aa0ff;color:#06131f' : 'var(--or);color:#191517'}">${esc(b.wk)}</span>` : '';
      if (!b.here) return `<div style="margin-top:8px;opacity:.6">🔴 <b>${esc(b.name.split(' ')[0])}</b> <small class="mut">pas connecté${b.plan ? ' (prévu ' + esc(b.pk) + ' à ' + esc(b.plan) + ')' : ''}</small></div>`;
      return `<details style="margin-top:8px"><summary style="cursor:pointer;display:flex;align-items:center;gap:8px;list-style:none"><span ${adm && b.uid ? `data-as="${b.uid}" title="Voir comme ${esc(b.name.split(' ')[0])}"` : ''}>${fini ? '✅' : '🟢'} <b>${esc(b.name.split(' ')[0])}</b>${adm ? ' 👁️' : ''}</span>${site}${b.wrong ? '<small>⚠️ prévu à ' + esc(b.pk) + '</small>' : ''}${b.off ? '<small style="color:var(--bad)">⚠️ ' + (b.sc ? 'école au planning' : 'pas prévu') + '</small>' : ''}<span style="margin-left:auto;font-weight:700;color:${fini ? 'var(--ok)' : 'inherit'}">${fini ? '✓ Fini' : tot ? nd + '/' + tot : '–'}</span></summary>
        ${tot ? `<div class="bar" style="margin:6px 0 4px;height:6px"><i style="width:${Math.round(nd / tot * 100)}%"></i></div>` : ''}
        <div style="margin:6px 0 2px;font-size:13px;line-height:1.55">${(b.dn || []).map((x) => `<div style="color:var(--ok)">✓ ${esc(x)}</div>`).join('')}${b.left.map((x) => `<div style="color:var(--or)">• ${esc(x)}</div>`).join('')}${tot ? '' : '<span class="mut">Rien à faire pour l\'instant</span>'}<small class="mut">Connecté depuis ${esc(b.at)}</small></div>${b.uid ? `<button class="btn small ghost" data-ph="${b.uid}" data-kn="${esc(b.name.split(' ')[0])}" style="margin-top:8px;margin-right:6px">📷 Voir ses photos</button>` : ''}${b.uid ? `<button class="btn small ghost" data-kick="${b.uid}" data-kn="${esc(b.name.split(' ')[0])}" style="margin-top:8px">⏏ Déconnecter ${esc(b.name.split(' ')[0])}</button>` : ''}</details>`;
    }).join('') : '<br><small class="mut">Personne de connecté pour l\'instant.</small>'}</${calm ? 'details' : 'div'}>` : ''}
    ${(D.notices || []).map((n) => `<div class="banner" style="border-color:${n.read ? 'var(--bd)' : 'var(--gold)'};margin-bottom:10px"><b style="color:var(--gold)">📣 Message de ${esc(n.created_by || 'ton responsable')}</b><br><span style="white-space:pre-wrap">${esc(n.body)}</span>${n.read ? '<br><small class="mut">✓ Lu</small>' : `<br><button class="btn small" data-rd="${n.id}" style="margin-top:8px">J'ai lu ✓</button>`}</div>`).join('')}
    ${D.closed ? `<div class="banner" style="border-color:var(--ok)"><b>Service clôturé ✓</b><br>Merci ${esc(D.closed_by || '')}. Bon repos !</div>` : ''}
    <div class="stack ${firstIn ? 'cascade' : ''}" style="margin-top:10px">${mineIdx.map((i) => rowT(D.tasks[i], i)).join('')}</div>
    ${otherIdx.length ? `<details id="oth" class="banner" style="margin-top:20px" ${st.othOpen || helpMode ? 'open' : ''}><summary style="cursor:pointer"><b>🤝 Aider un collègue</b> <span class="mut">· ${otherIdx.filter((i) => !D.tasks[i].done).length} tâche${otherIdx.filter((i) => !D.tasks[i].done).length > 1 ? 's' : ''} chez les autres</span></summary><p class="mut" style="margin:8px 2px;font-size:13px">Ce sont les tâches de tes collègues. Tu peux en reprendre une pour les aider.</p><div class="stack">${otherIdx.map((i) => rowT(D.tasks[i], i)).join('')}</div></details>` : ''}
    ${calm && !allDone && nDone ? `<button class="btn small ghost" id="sd" style="margin-top:12px">${st.showDone ? 'Masquer les tâches faites' : '✓ ' + nDone + ' tâche' + (nDone > 1 ? 's' : '') + ' faite' + (nDone > 1 ? 's' : '') + ' · voir'}</button>` : ''}
    ${total === 0 ? '<p class="mut">Aucune tâche pour ce service.</p>' : ''}
    ${D.readonly && !D.closed ? `<div class="banner" style="margin-top:14px"><b>👀 Mode vérification</b><br>${st.clean ? 'Tu fais du nettoyage : choisis toi-même les tâches que tu veux faire (même celles de tes collègues), elles seront à ton nom et disparaîtront de leur liste.' : 'Tu suis le service en direct : aucune tâche à cocher. Si tu fais du nettoyage, active-le ci-dessous.'}<br><button class="btn small ${st.clean ? 'ghost' : ''}" id="cm" style="margin-top:10px">${st.clean ? 'Revenir en mode vérification' : '🧹 Je fais du nettoyage'}</button></div>` : ''}
    ${!D.closed && total && !D.readonly ? (D.me_done
      ? `<div class="banner" style="margin-top:18px;border-color:var(--ok)"><b>✓ Ta part est validée</b><br>Merci ! ${rem ? `Il reste ${rem} tâche${rem > 1 ? 's' : ''} à cocher par l'équipe : le service sera clôturé automatiquement quand tout sera fait.` : 'Le service se clôture dès que les relevés de températures sont faits.'}</div>`
      : `<button class="btn ${canFin ? 'ok' : ''} full" id="fin" style="margin-top:18px" ${canFin ? '' : 'disabled'}>J'ai fini mes tâches</button><p class="mut" style="font-size:13px;margin:8px 2px 0">${!(D.mine) ? 'Coche tes tâches, puis valide ta part sans attendre les autres.' : tm ? 'Fais d\'abord les relevés de températures.' : 'Ta part sera validée. Pas besoin d\'attendre les collègues.'}</p>`) : ''}
    ${!D.closed && (D.finishers || []).length ? `<p class="mut" style="font-size:13px;margin:10px 2px 0">Ont validé leur part : ${D.finishers.map((f) => esc(f.name)).join(', ')}</p>` : ''}
    <button class="btn ghost full" id="sg" style="margin-top:14px">⚠️ Signaler un problème ou du matériel à réparer</button>
    <div style="height:20px"></div>${nav('service')}</div>`;
  { const sig = HTMLV.replace(/data-st="[^"]*"/g, '').replace(/data-t0="[^"]*"/g, ''), cur = app.firstElementChild; // même écran qu'avant : on ne le redessine pas (plus de clignotement)
    if (!(cur && cur.__sig === sig)) { const y = window.scrollY; app.innerHTML = HTMLV; if (app.firstElementChild) app.firstElementChild.__sig = sig; window.scrollTo(0, y); } }
  bindNav();
  const bi = $('.bar i'); if (bi) requestAnimationFrame(() => requestAnimationFrame(() => { bi.style.width = bi.dataset.w + '%'; st.prevPct = pct; }));
  app.querySelectorAll('.main').forEach((b) => b.onclick = () => tap(+b.dataset.i));
  app.querySelectorAll('[data-p]').forEach((b) => b.onclick = () => tap(+b.dataset.p));
  app.querySelectorAll('[data-r]').forEach((b) => b.onclick = () => postponeTask(+b.dataset.r));
  app.querySelectorAll('[data-x]').forEach((b) => b.onclick = () => passTask(+b.dataset.x));
  app.querySelectorAll('[data-n]:not(.nav button)').forEach((b) => { if (b.closest('.task')) b.onclick = () => sheet(D.tasks[+b.dataset.n].title, esc(D.tasks[+b.dataset.n].info)); });
  const c = $('#fin'); if (c) c.onclick = finishMine;
  const od = $('#oth'); if (od) od.addEventListener('toggle', () => { st.othOpen = od.open; });
  const csb = $('#csb'); if (csb) csb.onclick = async () => { if (!confirm('Tu confirmes avoir remis les caisses à Manu ?')) return; const r = await api('caisses_done', { body: {} }); if (r && r.ok) { D.caisses = 0; renderService(); } else alert((r && r.error) || 'Erreur, réessaie.'); };
  const hb = $('#hlp'); if (hb) hb.onclick = () => {
    if (od) { od.open = true; st.othOpen = true; }
    const r = hb.getBoundingClientRect(), em = ['❤️', '💛', '🤝', '⭐', '🔥', '💪'];
    for (let k = 0; k < 14; k++) { const e = document.createElement('div'); e.textContent = em[k % em.length]; e.className = 'hrt'; e.style.cssText = `left:${r.left + r.width * Math.random()}px;top:${r.top}px;animation-delay:${k * 40}ms;font-size:${18 + Math.random() * 18}px`; document.body.appendChild(e); setTimeout(() => e.remove(), 1700); }
    const t0 = (od ? od.querySelector('.task:not(.done)') : null) || app.querySelector('.task:not(.done)'); if (t0) setTimeout(() => { t0.scrollIntoView({ behavior: 'smooth', block: 'center' }); t0.classList.add('fresh'); }, 450);
  };
  app.querySelectorAll('[data-ph]').forEach((k) => k.onclick = async (e) => { e.preventDefault(); k.disabled = true; await viewUserPhotos(+k.dataset.ph, k.dataset.kn); k.disabled = false; });
  app.querySelectorAll('[data-kick]').forEach((k) => k.onclick = async (e) => {
    e.preventDefault(); if (!confirm('Déconnecter ' + k.dataset.kn + ' du service ?\nSes tâches restantes seront redistribuées aux autres.')) return;
    k.disabled = true; const r = await api('presence_kick', { body: { id: +k.dataset.kick } });
    if (!r.ok) { alert(r.error || 'Impossible de déconnecter.'); k.disabled = false; return; }
    viewService(true);
  });
  const sdb = $('#sd'); if (sdb) sdb.onclick = () => { st.showDone = !st.showDone; renderService(); };
  const cmb = $('#cm'); if (cmb) cmb.onclick = () => { st.clean = !st.clean; renderService(); };
  const pbb = $('#pb'); if (pbb) pbb.onclick = () => { const i = D.tasks.findIndex((t) => t.id === D.payback.task_id); if (i >= 0) tap(i); };
  const gt = $('#gt'); if (gt) gt.onclick = viewTemps;
  app.querySelectorAll('[data-rd]').forEach((b) => b.onclick = async () => { b.disabled = true; await api('notice_read', { body: { id: +b.dataset.rd } }); const n = (D.notices || []).find((x) => x.id === +b.dataset.rd); if (n) n.read = true; renderService(); });
  const sg = $('#sg'); if (sg) sg.onclick = () => viewSignal();
}
async function viewUserPhotos(uid, name) {
  const r = await api('user_photos', { q: { id: uid } });
  const o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;z-index:85;background:rgba(0,0,0,.92);overflow:auto;padding:20px';
  const zoom = (src) => { const z = document.createElement('div'); z.style.cssText = 'position:fixed;inset:0;z-index:95;background:#000;display:flex;align-items:center;justify-content:center'; z.innerHTML = `<img src="${src}" style="max-width:100%;max-height:100%">`; z.onclick = () => z.remove(); document.body.appendChild(z); };
  o.innerHTML = `<div style="max-width:560px;margin:0 auto"><div class="row" style="margin-bottom:12px"><h2 class="grow" style="margin:0">📷 Photos de ${esc(name)}</h2><button class="btn ghost small" id="vpx">Fermer</button></div>${!r.ok ? `<p class="err">${esc(r.error || 'Erreur')}</p>` : r.items.length ? r.items.map((it) => `<div class="card stack" style="margin-bottom:10px"><b>${esc(it.title)}</b><small class="mut">${esc(it.site)} · ${esc(it.at)}</small><div style="display:flex;flex-wrap:wrap;gap:8px">${it.photos.map((f) => `<img src="api.php?a=photo&f=${encodeURIComponent(f)}" loading="lazy" style="width:46%;border-radius:12px;cursor:pointer" data-z>`).join('')}</div></div>`).join('') : `<div class="banner">${esc(name)} n'a pas encore envoyé de photo aujourd'hui.</div>`}</div>`;
  document.body.appendChild(o);
  o.querySelector('#vpx').onclick = () => o.remove();
  o.querySelectorAll('[data-z]').forEach((i) => i.onclick = () => zoom(i.src));
}
function sheet(title, bodyHtml) {
  const el = document.createElement('div'); el.className = 'sheet';
  el.innerHTML = `<div><div class="eyebrow">${IC.flame}<span>${esc(title)}</span></div><p style="margin:0;white-space:pre-wrap">${bodyHtml}</p><button class="btn ghost">Fermer</button></div>`;
  el.onclick = (e) => { if (e.target === el || e.target.tagName === 'BUTTON') el.remove(); };
  document.body.appendChild(el);
}
// passer l'une de mes tâches à un collègue connecté (avec, si on veut, l'une des siennes en échange)
async function passTask(i) {
  if (busy || D.closed) return; const t = D.tasks[i]; if (!t || !t.passable) return;
  const o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;padding:24px';
  const box = (h) => { o.innerHTML = `<div class="card stack" style="max-width:380px;width:100%;max-height:85vh;overflow:auto;padding:22px;text-align:center">${h}</div>`; };
  document.body.appendChild(o); box('<p class="mut">Chargement…</p>');
  const j = await api('pass_options', { q: { site: st.site } });
  if (!j || !j.ok) { o.remove(); alert((j && j.error) || 'Impossible pour le moment.'); return; }
  const close = () => o.remove();
  if (!j.people.length) { box(`<div style="font-size:44px">🔄</div><h2 style="margin:0">Personne d'autre n'est là</h2><p class="mut" style="margin:0">Aucun collègue n'est connecté pour le moment : tu ne peux pas passer cette tâche.</p><button class="btn ghost" id="px0">Fermer</button>`); $('#px0').onclick = close; return; }
  const pick = () => {
    box(`<div style="font-size:44px">🔄</div><h2 style="margin:0">Passer à qui ?</h2><p class="mut" style="margin:0"><b>${esc(t.title)}</b></p>${j.people.map((p, k) => `<button class="btn" data-pp="${k}">${esc(p.name)}</button>`).join('')}<button class="btn ghost" id="px0">Annuler</button>`);
    $('#px0').onclick = close; o.querySelectorAll('[data-pp]').forEach((b) => b.onclick = () => swap(j.people[+b.dataset.pp]));
  };
  const go = async (p, sw) => {
    box('<p class="mut">Envoi…</p>'); busy = true; const r = await api('task_pass', { q: { site: st.site }, body: { task_id: t.id, to: p.id, swap_id: sw || 0 } }); busy = false; close();
    if (r && guard(r)) return; if (!r || !r.ok) alert((r && r.error) || 'Impossible pour le moment.'); await viewService(true);
  };
  const swap = (p) => {
    box(`<div style="font-size:44px">🔄</div><h2 style="margin:0">Avec ${esc(p.name)}</h2><p class="mut" style="margin:0">Tu lui passes <b>${esc(t.title)}</b>.<br>Veux-tu prendre une de ses tâches en échange ?</p><button class="btn ok" id="pxn">Non, je lui passe juste</button>${p.tasks.map((x, k) => `<button class="btn ghost" data-sw="${k}">↔ Prendre : ${esc(x.title)}</button>`).join('')}<button class="btn ghost" id="pxb">← Retour</button>`);
    $('#pxn').onclick = () => go(p, 0); $('#pxb').onclick = pick; o.querySelectorAll('[data-sw]').forEach((b) => b.onclick = () => go(p, p.tasks[+b.dataset.sw].id));
  };
  pick();
}
// reporter une tâche qui revient de temps en temps (hebdo, 15 jours, mensuelle) : au prochain jour d'ouverture, 4 jours maximum
async function postponeTask(i) {
  if (busy || D.closed) return; const t = D.tasks[i]; if (!t || !t.postp) return;
  const opts = t.postp.options || [{ day: '', svc: '', label: t.postp.label, left: t.postp.left }];
  const ch = await new Promise((res) => {
    const o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;padding:24px';
    o.innerHTML = `<div class="card stack" style="max-width:360px;width:100%;text-align:center;padding:22px;max-height:90vh;overflow:auto"><div style="font-size:44px">⏭️</div><h2 style="margin:0">Reporter à quand ?</h2><p class="mut" style="margin:0"><b>${esc(t.title)}</b><br>Choisis le service où elle te sera proposée (4 jours maximum après le jour prévu).</p>${opts.map((x, k) => `<button class="btn ok" data-o="${k}">${esc(x.label)}</button>`).join('')}<button class="btn ghost" id="rn">Non, je la fais</button></div>`;
    document.body.appendChild(o);
    o.querySelectorAll('[data-o]').forEach((b) => b.onclick = () => { o.remove(); res(opts[+b.dataset.o]); }); $('#rn').onclick = () => { o.remove(); res(null); };
  });
  if (!ch) return;
  busy = true; const j = await api('chore_postpone', { q: { site: st.site }, body: { task_id: t.id, day: ch.day, svc: ch.svc } }); busy = false;
  if (j && guard(j)) return;
  if (!j || !j.ok) alert((j && j.error) || 'Impossible de reporter pour le moment.');
  await viewService(true);
}
function askHelp(name) {
  return new Promise((res) => {
    const o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;z-index:60;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;padding:24px';
    o.innerHTML = `<div class="card stack" style="max-width:360px;width:100%;text-align:center;padding:22px"><div style="font-size:44px">🤝</div><h2 style="margin:0">Tu veux aider ${esc(name)} ?</h2><p class="mut" style="margin:0">C'est sa tâche : ${esc(name)} ne la verra plus à faire.</p><div class="row" style="justify-content:center"><button class="btn ok" id="hy">Oui, j'aide</button><button class="btn ghost" id="hn">Non</button></div></div>`;
    document.body.appendChild(o);
    $('#hy').onclick = () => { o.remove(); res(true); }; $('#hn').onclick = () => { o.remove(); res(false); };
  });
}
// contrôle qualité de la photo avant envoi : trop sombre, trop claire, uniforme (objectif caché) ou floue
// la photo doit être prise avec l'appareil photo, pas choisie dans la galerie : une image dont la date n'est pas de maintenant est refusée
const PHOTO_MSG = 'Prends la photo maintenant avec l\'appareil photo : les images de la galerie ne sont pas acceptées.';
const freshPhoto = (f) => !f || !f.lastModified || Math.abs(Date.now() - f.lastModified) < 10 * 60 * 1000;
async function photoCheck(f, floor) {
  try {
    let bmp; try { bmp = await createImageBitmap(f, { imageOrientation: 'from-image' }); } catch (e) { bmp = null; }
    if (!bmp) bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = rej; im.src = URL.createObjectURL(f); });
    const w0 = bmp.width || bmp.naturalWidth, h0 = bmp.height || bmp.naturalHeight, k = Math.min(1, 240 / Math.max(w0, h0));
    const w = Math.max(8, Math.round(w0 * k)), h = Math.max(8, Math.round(h0 * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(bmp, 0, 0, w, h);
    const d = g.getImageData(0, 0, w, h).data, n = w * h, L = new Float32Array(n); let sum = 0;
    for (let i = 0; i < n; i++) { L[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2]; sum += L[i]; }
    const mean = sum / n; let v = 0; for (let i = 0; i < n; i++) v += (L[i] - mean) ** 2; const sd = Math.sqrt(v / n);
    let ls = 0, lq = 0, m = 0;
    for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, lap = 4 * L[i] - L[i - 1] - L[i + 1] - L[i - w] - L[i + w]; ls += lap; lq += lap * lap; m++; }
    const lv = lq / m - (ls / m) ** 2;
    if (mean < (floor ? 25 : 40)) return { ico: '🌑', t: 'Photo trop sombre', m: 'Allume la lumière ou utilise le flash, puis reprends la photo.' };
    if (mean > (floor ? 247 : 238)) return { ico: '☀️', t: 'Photo trop claire', m: 'Évite le reflet ou le contre-jour, puis reprends la photo.' };
    if (floor) return null; // un sol uni et brillant est normal : pas de contrôle de netteté
    if (sd < 6) return { ico: '🙈', t: 'Photo presque unie', m: 'On ne voit rien : l\'objectif est peut-être caché ou collé au mur. Reprends la photo.' };
    if (lv < 5) return { ico: '🌫️', t: 'Photo floue', m: 'Tiens bien le téléphone, attends la mise au point, puis reprends la photo.' };
    return null;
  } catch (e) { return null; } // en cas de doute on accepte la photo
}
function photoWarn(b) { // { a: 'retake' } ou { a: 'ask', to: id du vérificateur } : l'employé n'est jamais bloqué
  return new Promise((res) => {
    const rv = (D && D.reviewers) || [];
    const o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center;padding:24px';
    o.innerHTML = `<div class="card stack" style="max-width:360px;width:100%;text-align:center;padding:22px"><div style="font-size:44px">${b.ico}</div><h2 style="margin:0">${esc(b.t)}</h2><p class="mut" style="margin:0">${esc(b.m)}</p><button class="btn" id="pwr">${IC.cam} Reprendre la photo</button>
      ${rv.length ? `<div class="mut" style="font-size:13px;margin-top:4px"><b>Demande à ton responsable si c'est bon</b> : il reçoit la photo tout de suite. Tu pourras valider ton service quand il aura répondu :</div>${rv.map((r) => `<button class="btn ghost" data-rv="${r.id}">📨 Demander à ${esc(r.name)}</button>`).join('')}` : ''}</div>`;
    document.body.appendChild(o);
    $('#pwr').onclick = () => { o.remove(); res({ a: 'retake' }); };
    o.querySelectorAll('[data-rv]').forEach((x) => x.onclick = () => { o.remove(); res({ a: 'ask', to: +x.dataset.rv }); });
  });
}
function photoTip(tip) { // conseil de propreté de l'IA : jamais bloquant, l'employé peut nettoyer puis reprendre la photo ou continuer
  return new Promise((res) => {
    const o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;z-index:80;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center;padding:24px';
    o.innerHTML = `<div class="card stack" style="max-width:360px;width:100%;text-align:center;padding:22px"><div style="font-size:44px">🧽</div><h2 style="margin:0">Nettoie encore un peu</h2><p style="margin:0;font-size:18px;font-weight:700">${esc(tip)}</p><button class="btn" id="ptr">${IC.cam} J'ai nettoyé, je reprends la photo</button><button class="btn ghost" id="ptk">Continuer quand même</button></div>`;
    document.body.appendChild(o);
    $('#ptr').onclick = () => { o.remove(); res('retake'); }; $('#ptk').onclick = () => { o.remove(); res('go'); };
  });
}
async function photoAI(file, t) {
  if (!D.ai) return null;
  const o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;z-index:75;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;color:#fff;text-align:center;padding:24px';
  o.innerHTML = '<div class="card" style="max-width:320px;width:100%;padding:22px"><div style="font-size:40px">🤖</div><b style="font-size:18px">Vérification de la photo…</b><div class="bar" style="margin:14px 0 4px"><i style="width:60%"></i></div><small class="mut">2 à 4 secondes</small></div>';
  document.body.appendChild(o);
  try {
    const small = await shrinkImg(file, 768, 0.7);
    const fd = new FormData(); fd.append('site', st.site); fd.append('title', t.title || ''); fd.append('info', t.info || ''); fd.append('photo', small);
    const r = await Promise.race([api('photo_ai', { body: fd }), new Promise((res) => setTimeout(() => res(null), 10000))]);
    if (r && r.ok && r.ai && typeof r.verdict === 'boolean') return { v: r.verdict, why: r.why || '', tip: r.tip || '' };
    return null;
  } catch (e) { return null; } finally { o.remove(); }
}
async function tap(i) {
  if (busy || D.closed) return;
  const t = D.tasks[i];
  if (OWN(t)) { st.clean = true; } // Jérôme touche sa tâche : le mode nettoyage s'active tout seul
  if (!t.done && D.assign && t.assignee && !t.mine_task && !(await askHelp(t.assignee))) return;
  let addMode = false;
  if (t.done) { if (st.user && st.user.role === 'admin') return send({ task_id: t.id, done: 0 }); if (!t.none_ok || RO()) return; if (!confirm('Ajouter une photo à cette tâche ?')) return; addMode = true; } // après « Rien à relever », on peut finalement ajouter une photo
  if (!t.photo_req) return send({ task_id: t.id, done: 1 });
  if (t.none_ok && !addMode) { // bouton « Rien à relever » : valide la tâche sans photo
    const c = await new Promise((res) => { const o = document.createElement('div'); o.style.cssText = 'position:fixed;inset:0;z-index:52;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;padding:24px'; o.innerHTML = `<div class="card stack" style="max-width:380px;width:100%;text-align:center;padding:22px"><b style="font-size:18px">${esc(t.title)}</b><div style="text-align:left;font-size:16px;line-height:1.5;background:rgba(255,255,255,.07);border-radius:12px;padding:14px"><div style="font-size:30px;text-align:center">📅📸</div><b>La DLC, c'est la date écrite sur l'emballage</b> (« à consommer jusqu'au… »).<br><br>Tu jettes un produit périmé ?<br>👉 <b>Prends en photo l'emballage</b>, là où on voit la date.<br><br>Par exemple : 🥫 une boîte de conserve, 🧀 un sachet d'emmental, 🥓 des lardons, 🍗 un sachet de poulet.<br><br>Une photo par produit jeté.<br>Tu n'as rien jeté ? Touche <b>« Rien à relever »</b>.</div><button class="btn" id="nx1">${IC.cam} Prendre la photo</button><button class="btn ok" id="nx2">✅ Rien à relever</button><button class="btn ghost" id="nx3">Annuler</button></div>`; document.body.appendChild(o); const f = (v) => () => { o.remove(); res(v); }; o.querySelector('#nx1').onclick = f('photo'); o.querySelector('#nx2').onclick = f('none'); o.querySelector('#nx3').onclick = f('cancel'); });
    if (c === 'cancel') return; if (c === 'none') return send({ task_id: t.id, done: 1, none: 1, ai_note: 'Rien à relever' });
  }
  const need = Math.max(1, t.photos_needed || 1), got = [], notes = []; let askrv = 0;
  const snap = () => {
    document.querySelectorAll('input.snapin').forEach((x) => x.remove());
    const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.setAttribute('capture', 'environment'); f.className = 'snapin'; f.style.cssText = 'position:fixed;left:-999px;top:0;opacity:0;width:1px;height:1px';
    document.body.appendChild(f); // l'input reste dans la page : sur certains téléphones l'événement est perdu quand il est détaché
    const got1 = async () => {
      if (!f.files || !f.files[0] || f.dataset.used) return; f.dataset.used = '1';
      if (!freshPhoto(f.files[0])) { alert(PHOTO_MSG); f.remove(); return snap(); }
      const file = f.files[0], bad = await photoCheck(file, /sol|serpill|balai|lave|mop|carrel/i.test(t.title || ''));
      let why = null, to = 0;
      if (bad) { const r = await photoWarn(bad); if (r.a === 'retake') { f.remove(); return snap(); } why = bad.t; to = r.to; } // « Reprendre » : on relance l'appareil photo
      if (!why) { const ai = await photoAI(file, t); if (ai && ai.v === false) { const r = await photoWarn({ ico: '🤖', t: 'Cette photo ne semble pas bonne', m: ai.why || 'Elle ne montre pas ce qu\'il faut pour cette tâche.' }); if (r.a === 'retake') { f.remove(); return snap(); } why = 'IA : ' + (ai.why || 'photo douteuse'); to = r.to; } else if (ai && ai.v === true && ai.tip) { const r = await photoTip(ai.tip); if (r === 'retake') { f.remove(); return snap(); } why = 'IA (conseil propreté) : ' + ai.tip; } }
      if (why) { notes.push(why); askrv = to; }
      got.push(file); f.remove();
      if (got.length >= need) { const o = $('#ph2'); if (o) o.remove(); { const nn = addMode ? ['Photo ajoutée après coup'].concat(notes) : notes; send(Object.assign({ task_id: t.id, done: 1 }, addMode ? { add: '1' } : {}, nn.length ? { ai_note: nn.join(' | ').slice(0, 200) } : {}, askrv ? { ask_review: String(askrv) } : {}), got); } } else ask();
    };
    f.addEventListener('change', got1); f.addEventListener('input', got1);
    f.click();
  };
  const ask = () => {
    let o = $('#ph2'); if (o) o.remove();
    o = document.createElement('div'); o.id = 'ph2'; o.style.cssText = 'position:fixed;inset:0;z-index:50;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;padding:24px';
    o.innerHTML = `<div class="card stack" style="max-width:380px;width:100%;text-align:center;padding:22px"><div style="font-size:44px">📸</div><h2 style="margin:0">Photo ${got.length + 1} sur ${need}</h2>
      <p class="mut" style="margin:0">${t.info ? esc(t.info) + '<br>' : ''}${got.length ? 'Change d\'angle : prends la même zone sous un autre angle.' : need + ' photos avec des angles différents pour prouver le nettoyage.'}</p>
      <button class="btn" id="ph2g">${IC.cam} Prendre la photo ${got.length + 1}</button><button class="btn ghost" id="ph2x">Annuler</button></div>`;
    document.body.appendChild(o);
    $('#ph2g').onclick = snap; $('#ph2x').onclick = () => o.remove();
  };
  if (need > 1) ask(); else snap();
}
async function send(data, photo) {
  busy = true; st.fresh = data.done == 1 ? +data.task_id : 0;
  const fd = new FormData(); fd.append('site', st.site);
  Object.entries(data).forEach(([k, v]) => fd.append(k, v));
  if (st.clean) fd.append('clean', '1');
  if (photo) (Array.isArray(photo) ? photo : [photo]).forEach((p) => fd.append('photos[]', p));
  app.style.opacity = '.7';
  let up = null, setP = () => {}; if (photo) {
    up = document.createElement('div'); up.style.cssText = 'position:fixed;inset:0;z-index:70;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;color:#fff;text-align:center;padding:24px';
    up.innerHTML = '<div class="card" style="max-width:340px;width:100%;padding:22px"><div style="font-size:40px">📤</div><b id="upt" style="font-size:18px">Préparation de la photo…</b><div class="bar" style="margin:14px 0 8px"><i id="upb" style="width:6%"></i></div><small class="mut" id="upn">Ne ferme pas l\'appli</small></div>'; document.body.appendChild(up);
    setP = (n) => { const b = $('#upb'), t = $('#upt'), m = $('#upn'); if (b) b.style.width = Math.max(6, n) + '%'; if (t) t.textContent = n >= 100 ? 'Photo reçue ✓ validation…' : 'Envoi de la photo… ' + n + ' %'; if (m && n >= 100) m.textContent = 'Presque fini'; };
  }
  const j = await api('check', { body: fd, onprogress: photo ? setP : null });
  if (up) up.remove();
  app.style.opacity = ''; busy = false;
  if (guard(j)) return;
  if (!j.ok && j.net && photo && confirm('L\'envoi a échoué (réseau). Tes photos sont gardées : réessayer maintenant ?')) return send(data, photo);
  if (!j.ok) alert(j.error);
  if (j.ok && data.done == 1 && window.funDing) { window.__rec = j.rec || null; if (j.closed) { if (j.rec && window.funRecord) window.funRecord(); else if (window.funFanfare) window.funFanfare(); } else window.funDing(); }
  if (j.ok && j.closed) { await viewService(true); return celebrate(); }
  viewService(true);
}
async function finishMine() {
  busy = true; $('#fin').disabled = true;
  const fd = new FormData(); fd.append('site', st.site);
  const j = await api('finish', { body: fd });
  busy = false;
  if (guard(j)) return;
  if (!j.ok) { alert(j.error); return viewService(true); }
  await viewService(true);
  if (j.closed) { window.__rec = j.rec || null; if (window.funFanfare) { if (j.rec && window.funRecord) window.funRecord(); else window.funFanfare(); } celebrate(); }
}
function celebrate() {
  const ph = ['Belle équipe, à demain !', 'Cuisine impeccable. Merci !', 'Du travail propre, bravo.', 'Tout brille. Bonne soirée !'];
  const o = document.createElement('div'); o.className = 'over';
  o.innerHTML = `<div class="eyebrow">${IC.flame}<span>Service clôturé</span></div><h1>Tout est <em>OK !</em></h1>
    <svg width="96" height="96" viewBox="0 0 96 96" fill="none"><circle cx="48" cy="48" r="44" stroke="#2fbf68" stroke-width="6"/><path d="M28 50l14 14 28-32" stroke="#2fbf68" stroke-width="8" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="90" stroke-dashoffset="90"><animate attributeName="stroke-dashoffset" to="0" dur=".6s" fill="freeze"/></path></svg>
    <p style="font-size:18px;font-weight:700">${ph[Math.floor(Math.random() * ph.length)]}</p>${window.__rec ? `<p style="font-size:20px;font-weight:800;color:#ffd34d">🏆 Nouveau record ! ${Math.floor(window.__rec.secs / 60)} min ${String(window.__rec.secs % 60).padStart(2, '0')} s</p>` : ''}<button class="btn" id="end">Terminer</button>`;
  document.body.appendChild(o); if (window.noelSleigh) window.noelSleigh(true); if (window.funBigParty) window.funBigParty(o);
  for (let i = 0; i < 26; i++) { const e = document.createElement('i'); e.className = 'flame'; e.style.left = Math.random() * 100 + '%'; e.style.animationDelay = Math.random() * 1.5 + 's'; e.style.background = Math.random() > .5 ? '#ff6a26' : '#f2b740'; o.appendChild(e); }
  $('#end').onclick = () => { o.remove(); viewService(true); };
}

// ---------- températures ----------
async function viewTemps() {
  stopPoll(); st.view = 'temps';
  app.innerHTML = `<div class="enter">${head(st.sites[st.site].name)}<p class="mut">Chargement…</p></div>`;
  const [j, oil] = await Promise.all([api('temps', { q: { site: st.site } }), api('oil_info', { q: { site: st.site } })]);
  if (guard(j) || guard(oil)) return;
  if (!j.ok) { app.innerHTML = `<p class="err">${esc(j.error)}</p>${nav('temps')}`; bindNav(); return; }
  app.innerHTML = `<div>${head(st.sites[st.site].name)}<div class="eyebrow">${IC.flame}<span>Contrôle du jour</span></div>
    <h1>${'Relevés de<br>'}<em>températures</em></h1>
    ${j.equips.length && j.equips.every((e) => e.last && e.last.ok) ? '<div class="banner" style="border-color:var(--ok);margin-top:14px;text-align:center"><div style="font-size:44px">🧊</div><b style="font-size:20px;color:var(--ok)">Tout est frais !</b><br>Les relevés du jour sont faits : plus rien à faire pour aujourd\'hui, midi comme soir.</div>' : ''}<div class="stack" style="margin-top:18px">
    ${j.equips.map((e) => `<div class="card temp stack" data-id="${e.id}" data-min="${e.tmin}" data-max="${e.tmax}">
      <div class="row"><b class="grow" style="font-size:17px">${esc(e.name)}</b><span class="mut" style="font-size:13px;font-weight:700">${e.tmin}° à ${e.tmax}°C</span></div>
      ${e.last ? `<div class="row"><span class="val ${e.last.ok ? 'ok' : 'no'}">${e.last.val}°C</span><span class="tag ${e.last.ok ? 'g' : 'r'}">${e.last.ok ? 'OK' : 'HORS LIMITE'}</span><span class="mut" style="font-size:13px">à ${esc(e.last.at)}</span></div>` : '<span class="mut" style="font-size:14px">Pas encore relevé pour ce service</span>'}
      ${e.last && e.last.ok ? '' : `       <div class="row"><input class="v grow" inputmode="decimal" autocomplete="off" placeholder="Température °C" aria-label="Température de ${esc(e.name)}"><button type="button" class="btn ghost small sg" aria-label="Mettre le signe moins" style="min-width:56px;font-size:20px;font-weight:800">± −</button></div>
      <div class="hint"></div><select class="act" style="display:none"><option value="">Action corrective…</option>${st.actions.map((a) => `<option>${esc(a)}</option>`).join('')}</select>
      <div class="err"></div><button class="btn small save">Enregistrer</button>`}</div>`).join('')}
    </div>${oil.ok ? (() => {
      const lc = oil.last_change ? new Date(oil.last_change.replace(' ', 'T')) : null, hrs = lc ? (Date.now() - lc.getTime()) / 3600000 : null;
      const locked = lc && hrs < 24;
      const rem = lc ? 7 * 86400000 - (Date.now() - lc.getTime()) : 0;
      const cdt = (ms) => { const m = Math.floor(ms / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60), mn = m % 60; return `${d} j ${h} h ${String(mn).padStart(2, '0')} min`; };
      const fr = (d) => d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' }) + ' à ' + d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
      const msg = !lc ? '<span class="tag m">AUCUN CHANGEMENT ENREGISTRÉ</span>' : rem > 0 ? `<span class="tag ${rem <= 2 * 86400000 ? 'r' : 'g'}">${rem <= 2 * 86400000 ? '⚠ ' : '✓ '}Dernier délai pour changer l\'huile dans <span id="cd" data-t="${lc.getTime()}">${cdt(rem)}</span> </span>` : '<span class="tag r">⚠ HUILE À CHANGER MAINTENANT (plus de 7 jours)</span>';
      return `<h2>Huile de friture</h2><div class="card stack" id="oil">
      ${locked ? `<div class="banner"><b>✓ Huile propre, parfait !</b><br><small>Changée et friteuse nettoyée le ${esc(fr(lc))} par ${esc(oil.items[0] ? oil.items[0].user_name : '')}.</small></div>` : (lc ? `<div class="mut" style="font-size:14px">Dernier changement : ${esc(fr(lc))}</div>` : '')}
      <div>${msg}</div>
      <div class="row" style="flex-wrap:wrap"><button class="btn ${lc && rem > 0 ? 'ghost ' : ''}small" data-o="change">${lc && rem > 0 ? 'Changer l\'huile avant les 7 jours' : 'Huile changée + friteuse nettoyée'}</button></div><div class="hint">Photo obligatoire : le nom de la personne est enregistré. On peut changer l'huile avant les 7 jours si besoin.</div>
      <div class="err" id="oe"></div>
      ${oil.items.map((i) => `<small class="mut">${esc(oil.labels[i.kind] || '')} · ${esc(i.created_at.slice(8, 10) + '/' + i.created_at.slice(5, 7))} ${esc(i.created_at.slice(11, 16))} · ${esc(i.user_name)}</small>`).join('')}</div>`;
    })() : ''}<div style="height:20px"></div>${nav('temps')}</div>`;
  bindNav();
  const cd = $('#cd');
  if (cd) { const tick = () => { const el = $('#cd'); if (!el || st.view !== 'temps') return clearInterval(iv); const m = Math.max(0, Math.floor((7 * 86400000 - (Date.now() - +el.dataset.t)) / 60000)); el.textContent = `${Math.floor(m / 1440)} j ${Math.floor((m % 1440) / 60)} h ${String(m % 60).padStart(2, '0')} min`; }; var iv = setInterval(tick, 30000); }
  app.querySelectorAll('[data-o]').forEach((b) => b.onclick = () => {
    $('#oe').textContent = '';
    const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.setAttribute('capture', 'environment');
    f.onchange = async () => {
      if (!f.files[0]) return;
      if (!freshPhoto(f.files[0])) { alert(PHOTO_MSG); return; }
      b.disabled = true; const fd = new FormData(); fd.append('site', st.site); fd.append('kind', b.dataset.o); fd.append('photo', f.files[0]);
      const r = await api('oil_save', { body: fd }); if (guard(r)) return;
      if (!r.ok) { $('#oe').textContent = r.error; b.disabled = false; return; }
      viewTemps();
    };
    f.click();
  });
  app.querySelectorAll('.temp').forEach((c) => {
    if (!$('.v', c)) return; // relevé déjà fait et conforme : rien à saisir
    const min = +c.dataset.min, max = +c.dataset.max, inp = $('.v', c), act = $('.act', c); let photo = null;
    $('.sg', c).onclick = () => { const t = inp.value.trim().replace('−', '-'); inp.value = t.startsWith('-') ? t.slice(1) : '-' + t; inp.focus(); inp.oninput(); };
    const val = () => parseFloat(inp.value.replace(',', '.').replace('−', '-'));
    const bad = () => { const v = val(); return !isNaN(v) && (v < min || v > max); };
    inp.oninput = () => {
      const v = val(), has = !isNaN(v), b = has && (v < min || v > max), g = has && !b, h = $('.hint', c);
      act.style.display = b ? '' : 'none';
      c.classList.toggle('bad', b); c.classList.toggle('good', g); inp.classList.toggle('bad', b); inp.classList.toggle('good', g);
      h.className = 'hint' + (b ? ' bad' : g ? ' good' : '');
      h.textContent = b ? `✗ Hors limite (${min}° à ${max}°C) — choisis l'action corrective` : g ? '✓ Température conforme' : '';
    };
    $('.save', c).onclick = async () => {
      const er = $('.err', c); er.textContent = '';
      if (!inp.value.trim()) { er.textContent = 'Saisis la température.'; return; }
      if (bad() && !act.value) { er.textContent = 'Choisis l\'action corrective.'; return; }
      const fd = new FormData(); fd.append('site', st.site); fd.append('equip_id', c.dataset.id); fd.append('val', String(val())); fd.append('action', act.value);
      if (photo) fd.append('photo', photo);
      const r = await api('temp_save', { body: fd });
      if (guard(r)) return;
      if (!r.ok) { er.textContent = r.error; return; }
      viewTemps();
    };
  });
}

// ---------- livraison ----------
async function viewRecep() {
  stopPoll(); st.view = 'recep';
  app.innerHTML = `<div class="enter">${head(st.sites[st.site].name)}<p class="mut">Chargement…</p></div>`;
  const td = await api('recep_today', { q: { site: st.site } });
  if (guard(td)) return;
  if (!td.ok) { app.innerHTML = `<p class="err">${esc(td.error)}</p>${nav('recep')}`; bindNav(); return; }
  const photos = [];
  app.innerHTML = `<div>${head(st.sites[st.site].name)}<div class="eyebrow">${IC.flame}<span>Réception</span></div>
    <h1>${'Livraison<br>'}<em>reçue</em></h1>
    <div class="card stack" id="rc" style="margin-top:18px">
      <div><label for="sup">Fournisseur</label><input id="sup" placeholder="Ex. Metro, boucherie…" autocomplete="off"></div>
      <button type="button" class="btn ghost" id="ph">${IC.cam} Scanner le bon de livraison</button><div class="hint">Pose le bon à plat, bien éclairé, puis cadre-le : la photo se prend toute seule quand la feuille est bien encadrée. Pour un deuxième bon, scanne-le à la suite.</div>
      <div class="err" id="er"></div><button class="btn" id="sv">Enregistrer la livraison</button></div>
    <h2>Aujourd'hui</h2><div class="stack">${td.items.map((i) => `<div class="card row" style="padding:10px 14px"><div class="grow"><b>${esc(i.supplier)}</b><br><small class="mut">${esc(i.created_at.slice(11, 16))} · ${esc(i.user_name)}</small></div>${i.temp === null ? '<span class="tag g">REÇUE</span>' : `<span class="tag ${i.ok == 1 ? 'g' : 'r'}">${i.temp}°C</span>`}</div>`).join('') || '<p class="mut" style="font-size:14px">Aucune livraison enregistrée aujourd\'hui.</p>'}</div>
    <div style="height:20px"></div>${nav('recep')}</div>`;
  bindNav();
  const lab = () => { $('#ph').innerHTML = photos.length ? `${IC.cam} ${photos.length} bon${photos.length > 1 ? 's' : ''} scanné${photos.length > 1 ? 's' : ''} ✓ — scanner un autre bon` : `${IC.cam} Scanner le bon de livraison`; };
  $('#ph').onclick = async () => { if (photos.length >= 8) { $('#er').textContent = '8 photos maximum.'; return; } const sl = await scanLive(); if (sl !== 'fallback') { if (sl) { photos.push(sl); lab(); } return; } const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.setAttribute('capture', 'environment'); f.onchange = async () => { for (const x of f.files) { if (!freshPhoto(x)) { alert(PHOTO_MSG); continue; } if (photos.length >= 8) { $('#er').textContent = '8 photos maximum.'; break; } $('#ph').textContent = 'Scan en cours…'; photos.push(await scanDoc(x)); } lab(); }; f.click(); };
  $('#sv').onclick = async () => {
    const er = $('#er'); er.textContent = '';
    if (!$('#sup').value.trim()) { er.textContent = 'Indique le fournisseur.'; return; }
    if (!photos.length) { er.textContent = 'Photographie le bon de livraison.'; return; }
    $('#sv').disabled = true;
    const fd = new FormData(); fd.append('site', st.site); fd.append('supplier', $('#sup').value); fd.append('kind', 'sec'); photos.forEach((f) => fd.append('photos[]', f));
    const r = await api('recep_save', { body: fd }); $('#sv').disabled = false;
    if (guard(r)) return;
    if (!r.ok) { er.textContent = r.error; if (String(r.error).startsWith('📷')) { photos.length = 0; lab(); } return; } // bon illisible : la photo est effacée, il faut la reprendre
    viewRecep();
  };
}
// ---------- raccourci écran d'accueil ----------
(() => {
  const standalone = () => (window.matchMedia && matchMedia('(display-mode: standalone)').matches) || navigator.standalone === true;
  const ua = navigator.userAgent, inApp = /FBAN|FBAV|Messenger|Instagram|Line\//i.test(ua);
  const ios = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const seen = () => { try { return Date.now() - (+localStorage.getItem('pm_a2hs') || 0) < 3 * 86400000; } catch (e) { return false; } };
  const mark = () => { try { localStorage.setItem('pm_a2hs', String(Date.now())); } catch (e) {} };
  let deferred = null;
  const show = (html, onGo) => {
    if (document.getElementById('a2hs') || standalone() || seen() || inApp) return;
    const d = document.createElement('div'); d.id = 'a2hs'; d.className = 'banner';
    d.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:50;box-shadow:0 8px 30px rgba(0,0,0,.5)';
    d.innerHTML = `<div class="row"><div class="grow">${html}</div><button class="btn ghost small" id="a2x" aria-label="Fermer">✕</button></div>${onGo ? '<button class="btn small" id="a2go" style="margin-top:10px">Ajouter à l\'écran d\'accueil</button>' : ''}`;
    document.body.appendChild(d);
    d.querySelector('#a2x').onclick = () => { mark(); d.remove(); };
    if (onGo) d.querySelector('#a2go').onclick = async () => { d.remove(); mark(); await onGo(); };
  };
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); deferred = e;
    setTimeout(() => show('<b>Raccourci :</b> ajoute l\'appli à l\'écran d\'accueil de ton téléphone pour l\'ouvrir en un clic.', async () => { deferred.prompt(); try { await deferred.userChoice; } catch (x) {} deferred = null; }), 1500);
  });
  window.addEventListener('appinstalled', () => { mark(); const d = document.getElementById('a2hs'); if (d) d.remove(); });
  if (ios) setTimeout(() => show('<b>Ajoute l\'appli à l\'écran d\'accueil :</b> touche le bouton <b>Partager</b> (le carré avec une flèche vers le haut), puis <b>« Sur l\'écran d\'accueil »</b>.', null), 2500);
})();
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
      <div class="row"><b class="grow" style="font-size:17px">${esc(p.name)}</b>${st.user && st.user.role === 'admin' && !st.as && /^u\d+$/.test(p.key) && !p.me ? `<button class="btn ghost small" data-as="${p.key.slice(1)}">👁️ Voir comme</button>` : ''}${p.me ? '<span class="tag o">MOI</span>' : ''}</div>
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
const DEMO_NO = {
  plan: ['Pourquoi tu veux ton planning alors que tu es en mode test ? 🧐', 'Le planning, c\'est pour les vrais services. Là, tu t\'entraînes, tranquille 😄', 'En mode test, tu travailles quand tu veux. Même pas besoin de planning 😎', 'Mode test activé : le planning est parti en vacances 🏖️'],
  suivi: ['Ton suivi en mode test ? Tu as 100 % de réussite, c\'est du faux 😂', 'Pas de stats en mode test : tes exploits imaginaires ne comptent pas 🏆', 'Mode test : même le meilleur employé du monde n\'a aucun point ici 🤷'],
  signal: ['Signaler un vrai problème en mode test ? Le gérant va recevoir une fausse alerte 🚨😅', 'Tout va bien en mode test, y\'a rien à signaler (sauf ton enthousiasme) 🎉']
};
function demoNo(kind) {
  const L = DEMO_NO[kind], m = L[Math.floor(Math.random() * L.length)];
  app.innerHTML = `<div class="enter">${head()}<div style="text-align:center;padding:36px 8px"><div style="font-size:64px">🧪</div><h1>Mode <em>test</em></h1><p style="font-size:17px;line-height:1.5">${esc(m)}</p><p class="mut">Pour la vraie version, quitte le mode test avec la bannière en haut.</p></div>${nav(kind === 'plan' ? 'plan' : kind === 'suivi' ? 'suivi' : '')}</div>`;
  bindNav();
}
async function viewPlanning(mine) {
  stopPoll(); st.view = 'plan';
  if (st.demo) return demoNo('plan');
  if (mine !== undefined) st.pm = mine;
  app.innerHTML = `<div class="enter">${head()}<p class="mut">Chargement…</p></div>`;
  const j = await api('planning');
  if (j && j.code === 'login') { st.user = null; return viewLogin(); }
  const nv = st.access ? nav('plan') : '<button class="btn ghost" id="bk" style="margin-top:14px">Retour</button>';
  if (!j.ok) { app.innerHTML = `<p class="err">${esc(j.error)}</p>${nv}`; if (st.access) bindNav(); else $('#bk').onclick = init; return; }
  app.innerHTML = `<div>${head()}<div class="eyebrow">${IC.flame}<span>Emploi du temps</span></div><h1>Planning de la <em>semaine</em></h1>
    ${j.can_edit ? (() => { const m = new Map(); j.shifts.forEach((x) => { const k = x.user_id ? 'u' + x.user_id : 'n' + x.name; if (!m.has(k)) m.set(k, x.name); }); const L = [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], 'fr')); const fn = (n) => n.split(' ')[0], dup = new Set(L.map(([, n]) => fn(n)).filter((f, q, a) => a.indexOf(f) !== q)); return `<p class="mut" style="margin:12px 2px 6px">Choisis un employé :</p><div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px">${L.map(([k, n]) => `<button class="btn small ${st.pwho === k ? '' : 'ghost'}" data-pw="${esc(k)}">${esc(dup.has(fn(n)) ? fn(n) + ' ' + (n.split(' ')[1] || '').slice(0, 1).toUpperCase() + '.' : fn(n))}</button>`).join('')}</div>`; })() : '<div style="height:14px"></div>'}
    <div class="stack">${j.can_edit ? (st.pwho ? planCards(j, { who: st.pwho }) : '<div class="banner">Touche le prénom d\'un employé pour voir son planning.</div>') : j.shifts.some((x) => x.user_id === j.me) ? planCards(j, {}) : '<div class="card stack" style="padding:18px;text-align:center"><div style="font-size:56px;line-height:1">⏳</div><b style="font-size:18px">Ton planning arrive bientôt !</b><p class="mut" style="margin:0;font-size:15px">Tu connais déjà ton planning ? Laisse un peu de temps à ton responsable pour l\'intégrer dans ton application interne Pizza Mudio. 🙏</p></div>'}</div>
    <p class="mut" style="font-size:13px">Tu es prévenu par notification quand ton planning change. Les horaires modifiés ces 2 derniers jours sont marqués « MODIFIÉ ».</p>
    <div style="height:20px"></div>${nv}</div>`;
  if (st.access) bindNav(); else $('#bk').onclick = init;
  app.querySelectorAll('[data-pw]').forEach((b) => b.onclick = () => { st.pwho = st.pwho === b.dataset.pw ? '' : b.dataset.pw; viewPlanning(); });
}
const MOTIV = ["Un service nickel, c'est une équipe qui se serre les coudes 💪", "Chaque pizza que tu sors, c'est un sourire en plus pour un client 🍕", "Petit à petit, le four fait son nid… et toi tu fais la différence 🔥", "Propre, carré, régulier : c'est ça qui fait les grandes pizzerias ✨", "Un geste à la fois. Tu gères, et ça se voit 😎", "L'hygiène, c'est la signature des pros. Et toi t'es un pro 👌", "Bon service ! Aujourd'hui encore, on fait du beau boulot 🚀", "Le secret d'une bonne soirée ? De la bonne humeur et un plan de travail impeccable 😄", "Ensemble on va plus vite, et on finit plus tôt 🤝", "Même quand c'est le rush, garde le sourire : il se sert avec la pizza 😁", "Ce que tu fais bien aujourd'hui, les clients le goûtent ce soir 🍅", "T'es une pièce clé de l'équipe Pizza Mudio, ne l'oublie pas 🌟", "Fier du travail bien fait : c'est la meilleure des récompenses 🏆", "Un petit effort maintenant, une grosse tranquillité à la fin du service 😌", "La régularité bat le talent quand le talent n'est pas régulier. Toi, t'as les deux 💯", "Respire, souris, déroule ta liste : tout va bien se passer 🌴", 'Une équipe soudée, c\'est un service qui passe comme une lettre à la poste ✉️', 'Aujourd\'hui, tu es meilleur(e) qu\'hier. Continue 🚀', 'Le sourire, c\'est le meilleur ingrédient et il est gratuit 😁', 'Petit à petit, tout devient facile : garde le rythme 🐢➡️🐇', 'Un bon service commence par une bonne humeur 🌞', 'Merci d\'être là, l\'équipe a besoin de toi 🙏', 'Ce que tu fais bien aujourd\'hui, le client s\'en souvient demain ⭐', 'Les grandes équipes se construisent un service à la fois 🏗️', 'Respire, souris, on déroule 😎', 'Un geste propre, un client rassuré 🧼', 'Ta régularité fait la différence, même quand personne ne le dit 👏', 'Un petit effort de plus, et c\'est un service parfait 🎯', 'Ensemble, on va plus vite et on rigole plus 🤝', 'Fier(e) de toi pour ce que tu fais chaque jour 💛', 'Les détails font les grandes réputations 🔍', 'Un service, c\'est un match : on joue collectif ⚽', 'Bien rangé, bien nettoyé, bien dormi 😴', 'Un client satisfait, c\'est un client qui revient 🔁', 'T\'es un maillon fort de la chaîne, ne l\'oublie pas 🔗', 'La rigueur d\'aujourd\'hui, c\'est la tranquillité de demain 🧘', 'Une journée dure ? Tu as déjà fait le plus dur : venir 💪', 'Ce soir, tu peux être content(e) de ce que tu as fait 🌙', 'Rien ne vaut une équipe qui s\'entraide 🫶', 'Ton énergie, c\'est contagieux : sers-en 🔋', 'Avance à ton rythme, mais avance 🚶', 'Le meilleur moment pour bien faire, c\'est maintenant ⏱️', 'Chaque tâche cochée est une victoire 🏁', 'Sois fier(e) : tu fais tourner la maison 🏠', 'On nettoie aujourd\'hui pour briller demain ✨', 'La bonne humeur se partage, comme les pizzas 🍕', 'Le lundi, c\'est comme un jour normal mais avec plus de regrets ☕', 'Le café, c\'est de l\'amour en liquide. Servez-vous 😍', 'Aujourd\'hui je suis motivé(e) à 12 %, mais ça compte quand même 🔋', 'La vie est courte : mange le dessert en premier 🍰', 'Même un four chaud a besoin de se reposer. Toi aussi, n\'oublie pas de souffler 🔥', 'Si tout va mal, souris : ça fera flipper les problèmes 😁', 'On n\'a qu\'une vie, alors autant la passer à rigoler en cuisine 😂', 'Rappelle-toi : tu es la raison pour laquelle le service tourne 🌟', 'Un jour, on regardera ça en riant. Ou pas. Mais souris quand même 😅', 'Les plus belles histoires commencent par « on a fini le service » 📖', 'Mieux vaut un service tard que jamais de service ⏰', 'Je ne suis pas en retard, j\'arrive juste au bon moment pour le stress 🏃', 'Les héros portent des tabliers 🦸', 'La fatigue passe, la fierté reste 💛', 'Tu n\'es pas fatigué(e), tu es juste en mode économie d\'énergie 🔌', 'Le secret d\'une bonne journée ? Café, sourire, équipe 🤝', 'Fais de chaque service un petit chef-d\'œuvre 🎨', 'Un tablier, un sourire, et le monde est à toi 😎', 'Demain, tu seras content(e) d\'avoir bien fini ce soir 🌙', 'Il n\'y a pas de petit boulot, seulement de grands collègues 💪', 'Rire au travail, c\'est autorisé et même recommandé 😆', 'Aujourd\'hui, c\'est un bon jour pour être génial(e) ✨', 'Si la vie te donne des citrons, demande du sel et de la tequila 🍋', 'Dormir, c\'est comme être mort, mais en mieux. Profite de ta nuit 🛌', 'La mort est certaine, le ménage aussi. Profite de la vie entre les deux 🧹', 'Un jour on sera tous morts, alors autant bien nettoyer avant 💀', 'Notre hygiène est comme notre vie : il faut la soigner avant que ça tourne mal 🧼', 'La mort n\'attend pas, mais le plan de nettoyage non plus 🗓️', 'On n\'emporte rien dans la tombe, sauf la fierté du travail bien fait ⚰️', 'Un service bâclé, c\'est un fantôme de plus dans la cuisine 👻', 'Pense à tout nettoyer : le diable se cache dans les détails 😈', 'Même le Grand Faucheur a des horaires. Toi aussi, prends ta pause 💀', 'Ne remets pas à demain ce que tu peux faire aujourd\'hui, demain tu seras peut-être mort 😅', 'La vie est trop courte pour une pizza ratée 🍕', 'Le frigo ne se nettoie pas tout seul… Et c\'est bien dommage 🧊', 'Les températures, c\'est comme la vie : mieux vaut les relever avant que ça tourne 🌡️', 'Ce n\'est pas la taille de la pizza qui compte, c\'est la propreté du plan de travail 😏', 'Au pire, tu meurs. Mais d\'abord, finis ton service 💀', 'Chaque jour est un cadeau. Certains jours, c\'est juste un cadeau mal emballé 🎁', 'Le client a toujours raison, sauf quand il a tort. Là, on sourit quand même 😬', 'Si tu penses que personne ne te remarque, essaie de rater un nettoyage 👀', 'Le chef a toujours raison, sinon on fait comme lui 😅', 'La meilleure équipe du monde ? Celle qui range ensemble 🧽', 'On ne devient pas pro en un jour, mais on peut devenir drôle tout de suite 🤡', 'Ne sois pas comme la cendre : sois comme la braise 🔥', 'Aujourd\'hui, tu es sur le podium des plus motivés. Ou presque. 🥉', 'Aie confiance en toi : t\'as déjà survécu à 100 % de tes pires services 💯', 'Aujourd\'hui, si tout se passe bien, c\'est grâce à toi. Si ça se passe mal, c\'est la faute du four 🔥', 'Le stress passe, la crasse aussi, avec un bon coup d\'éponge 🧽', 'On ne fait pas d\'omelette sans casser des œufs, ni de service sans casser une croûte 🥚', 'Sourire fait travailler 17 muscles. Froncer les sourcils, 43. Fais des économies 😌', 'Un peu de folie rend la vie plus savoureuse, comme un piment dans le cari 🌶️', 'Un jour, tu seras un souvenir. Fais en sorte que ce soit un bon souvenir 🌅', 'La mort, c\'est comme la plonge : on y passe tous, un jour ou l\'autre 🧴', 'Le travail, c\'est la santé. Mais ne rien faire, c\'est la conserver 😴', 'Ne perds pas ton temps à dormir : tu en auras tout le reste de l\'éternité 💤', 'Si t\'as le moral à zéro, ouvre le frigo : il fait aussi -18 ❄️', 'Il faut toujours garder le sourire : les clients adorent, les squelettes aussi 💀', 'Certains jours, on est le chef. Les autres, on est le tablier 😂', 'Chaque jour compte. Surtout ceux où on finit tôt 🎉', 'Y\'a un terme pour la fatigue : « le service du lundi » 😴', 'La vie est une pizza : parfois croustillante, parfois brûlée, toujours à partager 🍕', 'Ne dis pas « j\'ai pas le temps ». Dis « j\'ai pas envie, mais je le fais quand même » 😅', 'Un bon boulot, une bonne équipe, un bon café : le trio gagnant ☕', 'Quand la vie te met KO, relève-toi : le sol est plein de miettes 🥖', 'Un sourire coûte moins cher qu\'un service raté et rapporte beaucoup plus 😁', 'Si tu lis ça, c\'est que tu es en vie. Bonne nouvelle, non ? 💚', 'Aujourd\'hui, la seule chose à craindre, c\'est d\'oublier le relevé de température 🌡️', 'Respire, c\'est juste un service. Pas la fin du monde. (Sauf si le frigo tombe en panne.) ❄️', 'Le travail en équipe : quand l\'un lave, l\'autre rigole, et l\'autre essuie 🧽', 'Si tu doutes de toi, rappelle-toi que tu as déjà survécu à une plonge de fin de soirée 🫧', 'Une équipe motivée vaut mieux que cent mauvaises excuses 🏆', 'Le secret du bonheur ? Une pause cigarette sans fumer, juste pour respirer 🌬️', 'La paperasse, c\'est comme la mort : inévitable, mais on peut la faire avec le sourire 📄', 'L\'humour noir, c\'est comme le café : pas pour tout le monde, mais ça réveille ☕'];
const motiv = () => { const n = (st.user && st.user.name || '').split(' ')[0]; if (!st.mt) st.mt = MOTIV[Math.floor(Math.random() * MOTIV.length)]; return `<div class="banner" style="margin-bottom:10px;border-color:var(--or)">💬 <b>${n ? esc(n) + ', ' : ''}</b>${esc(st.mt.charAt(0).toLowerCase() === st.mt.charAt(0) ? st.mt : st.mt.charAt(0).toLowerCase() + st.mt.slice(1))}</div>`; };
// ---------- signaler un problème / matériel à réparer ----------
const SG_CATS = { panne: ['Four', 'Frigo ou congélateur', 'Friteuse', 'Plonge / lave-vaisselle', 'Caisse / informatique', 'Autre matériel'], incident: ['Produit abîmé ou périmé', 'Nuisible', 'Fuite / dégât', 'Blessure ou accident', 'Autre'] };

// ---------- détente ----------
const JOKES = ['Pourquoi les plongeurs plongent-ils toujours en arrière ? Parce que sinon ils tombent dans le bateau 🤿', 'Que fait une fraise sur un cheval ? Tagada tagada 🍓', 'Quel est le comble pour un électricien ? De ne pas être au courant ⚡', 'Qu\'est-ce qu\'un canard qui a du goût ? Un canard-chic 🦆', 'Pourquoi les squelettes ne se battent jamais ? Ils n\'ont pas le cœur à ça 💀', 'Un steak croise un autre steak : « Salut, ça va ? » — « Bof, je suis haché… » 🥩', 'Pourquoi Superman porte-t-il un slip rouge ? Pour ne pas se faire repérer dans les cerises 🦸', 'Que dit un escargot sur le dos d\'une tortue ? « Wouhou, ça va vite ! » 🐌', 'Quel est le comble pour un jardinier ? De raconter des salades 🥬', 'Je voulais faire une blague sur les horloges… mais j\'ai pas le temps ⏰', 'Pourquoi les poissons détestent l\'ordinateur ? Peur du net 🐟', 'Que fait un crocodile qui surveille la pizzeria ? Il Lacoste la porte 🐊', 'Pourquoi les maths sont tristes ? Parce qu\'elles ont trop de problèmes 📐', 'Que dit un zéro à un huit ? Belle ceinture ! ⭕', 'Pourquoi le livre de maths est stressé ? Il a trop de problèmes à résoudre 📚', 'Comment appelle-t-on un chat tombé dans un pot de peinture le jour de Noël ? Un chat-peint de Noël 🐱', 'Que dit un fantôme quand il est triste ? « Je suis dans de beaux draps » 👻', 'Pourquoi les oiseaux volent vers le sud ? Parce que c\'est trop loin à pied 🐦', 'Que dit une imprimante dans l\'eau ? « J\'ai papier ! » 🖨️', 'Quel animal est le plus heureux ? Le hibou, parce que sa femme est chouette 🦉', 'Qu\'est-ce qui est jaune et qui attend ? Jonathan 🍌', 'Comment appelle-t-on un boomerang qui ne revient pas ? Un bâton 🪃', 'Pourquoi les éléphants ne sont pas sur les ordinateurs ? Peur des souris 🐘', 'Que dit un bébé souris à sa mère ? « Quand je serai grand, je serai chauve-souris » 🦇', 'Quel est le comble pour un cordonnier ? D\'avoir les pieds sur terre… et pas de semelles 👞', 'Pourquoi le soleil ne va pas à l\'école ? Il a déjà des millions de degrés ☀️', 'Que fait une vache quand elle ferme les yeux ? Du lait concentré 🐄', 'Quel est le fruit le plus drôle ? La poire… elle est toujours à la page 🍐', 'Pourquoi les vampires ne font jamais de sport ? Ils ont le sang qui ne circule pas 🧛', 'Qu\'est-ce qu\'un crocodile qui surveille ? Un Lacoste garde du corps 🐊', 'Comment appelle-t-on un chien sans pattes ? On ne l\'appelle pas, on va le chercher 🐕', 'Que dit la grande cheminée à la petite ? Tu es trop jeune pour fumer 🏭', 'Quel est le sport préféré des insectes ? Le cricket 🦗', 'Pourquoi Tarzan a les cheveux longs ? Parce qu\'il n\'a pas de coiffeur… ni de liane de ciseaux 🌴', 'Un homme entre dans un café… et plouf ! ☕', 'Quel est le comble pour un mécanicien ? De perdre la boule… de pétanque 🔧', 'Qu\'est-ce qu\'un lapin qui a de la chance ? Un lapin de printemps 🐇', 'Comment font les abeilles pour aller sur Internet ? Elles utilisent un site-ruche 🐝', 'Pourquoi le café est toujours en retard ? Il est passé par la filtre 😴', 'Que fait un geek quand il a froid ? Il se met dans un coin et attend la mise à jour du chauffage 💻', 'Quelle est la ville préférée des fantômes ? Hanté-vers 👻', 'Pourquoi les moutons n\'ont jamais chaud ? Ils ont un bon laine-isolant 🐑', 'Quel est le comble pour un pompier ? D\'être de feu 🔥', 'Que dit un fromage qui se cache ? « Caché-mir ! » 🧀', 'Pourquoi les poules traversent la route ? Pour aller au poulailler d\'en face 🐔', 'Quel est le comble pour un boulanger ? De ne pas avoir de pain sur la planche 🥖', 'Que dit un mur à un autre mur ? « On se retrouve au coin ! » 🧱', 'Comment appelle-t-on un poisson sans œil ? Un psn 🐟', 'Quel est le comble pour un dentiste ? D\'avoir un cabinet qui n\'a pas de caries 🦷', 'Pourquoi les plongeurs ont toujours de la chance ? Ils sont toujours dans le bain 🤿', 'Quel est l\'animal le plus rapide ? Le pou, il est toujours en tête 🐛', 'Que fait un chat devant un ordinateur ? Il surveille la souris 🐱', 'Pourquoi le vélo ne tient pas debout ? Parce qu\'il est crevé 🚲', 'Comment appelle-t-on un escargot sans coquille ? Un escargot sans domicile fixe 🐌', 'Quel est le comble pour un chanteur ? De chanter faux et d\'être juste 🎤', 'Qu\'est-ce qui est vert et qui fait des bulles ? Un cornichon qui prend un bain 🥒', 'Quel est le comble pour un photographe ? De se faire tirer le portrait 📸', 'Pourquoi les astronautes ne mangent pas de soupe ? Ils n\'aiment pas les trous noirs 🚀', 'Que dit un oignon qui se fait agresser ? « Aïe, je pleure ! » 🧅', 'Quel est le comble pour un boxeur ? D\'être sonné… alors qu\'il n\'a pas de téléphone 🥊', 'Quel est le comble de la patience ? Regarder la peinture sécher 🎨', 'Que dit une carotte à un lapin ? « Fais gaffe, je suis râpée ! » 🥕', 'Pourquoi le cheval aime les crêpes ? Parce qu\'il est à cheval sur les principes 🐴', 'Quel est le comble pour un électricien ? D\'avoir des idées noires dans le noir 💡', 'Comment appelle-t-on un ours sans dents ? Un ours en gélatine 🐻', 'Que fait un crayon quand il s\'ennuie ? Il se met à rien dessiner ✏️', 'Qu\'est-ce qui est blanc, noir et blanc ? Un zèbre qui descend l\'escalier 🦓', 'Pourquoi les girafes ont un long cou ? Parce que leurs pieds sentent mauvais 🦒', 'Quel est le comble pour un coiffeur ? De perdre le fil… de la discussion ✂️', 'Que dit une porte quand elle est contente ? « Je suis ouverte à tout ! » 🚪', 'Comment appelle-t-on une chauve-souris avec une perruque ? Une souris 🦇', 'Pourquoi les pingouins ne volent pas ? Parce qu\'ils n\'ont pas de billet d\'avion 🐧', 'Quelle est la différence entre un hibou et une chouette ? Aucune, c\'est du pareil au même 🦉', 'Quel est le comble d\'un menuisier ? De raconter des histoires à dormir debout 🪑', 'Que dit un citron à une orange ? « Tu me presses, là ? » 🍋', 'Pourquoi les maths sont toujours froides ? Parce qu\'il y a des racines carrées 🥶', 'Comment appelle-t-on un lion qui a perdu son sac ? Un lion sans-cage 🦁', 'Qu\'est-ce qu\'un chou-fleur qui fait du sport ? Un chou-fleur-aérobic 🥦', 'Que dit une montre à un réveil ? « Tu me fais perdre mon temps ! » ⌚', 'Pourquoi les voitures sont mal élevées ? Parce qu\'elles klaxonnent à table 🚗', 'Comment s\'appelle le frère de Mario qui fait du fromage ? Mozza-rio 🧀', 'Pourquoi le dictionnaire est toujours content ? Il a le dernier mot 📖', 'Quel est le comble pour un facteur ? De ne pas être dans ses petits papiers ✉️', 'Pourquoi les vaches ont des cloches ? Parce que leurs cornes ne marchent pas 🐄', 'Que dit une vague à une autre vague ? Rien, elle lui fait signe 🌊', 'Quel est le comble pour un jardinier ? De s\'occuper de ses oignons… et pleurer 🌱', 'Que fait un cuisinier quand il est triste ? Il fond en larmes 🍳', 'Pourquoi les skieurs ne se perdent jamais ? Parce qu\'ils suivent la piste ⛷️', 'Quelle est la boisson préférée des fantômes ? Le Coca-Boo 👻', 'Pourquoi le clown est fatigué ? Il a fait le cirque toute la nuit 🤡', 'Comment appelle-t-on un chat qui joue au foot ? Un chat-gardien 🥅', 'Que dit un spaghetti à un autre ? « On se retrouve à l\'ail dente ! » 🍝', 'Quel est le comble pour un cycliste ? De rouler les autres dans la farine 🚴', 'Qu\'est-ce qu\'un nuage qui a faim ? Un cumulus-affamé ☁️', 'Pourquoi la lune est contente ? Parce qu\'elle est pleine 🌕', 'Comment appelle-t-on un dinosaure qui ne fait pas de bruit ? Un dino-sourd 🦕', 'Que dit un sapin à une guirlande ? « Tu me brilles trop ! » 🎄', 'Quel est le comble pour un cuisinier ? De se mettre en boule quand on le fait rôtir 👨‍🍳', 'Pourquoi le poisson rouge tourne en rond ? Il cherche la sortie du bocal 🐠', 'Quel est le fruit préféré des fantômes ? La boo-nane 🍌', 'Comment appelle-t-on un hamster qui fait du yoga ? Un hamster-zen 🐹', 'Pourquoi les moustiques sont fous ? Parce qu\'ils piquent des crises 🦟', 'Que dit un livre à un autre livre ? « Quelle histoire ! » 📚', 'Comment appelle-t-on un boulanger qui court ? Un pain-pressé 🥐', 'Pourquoi les tomates ne parlent pas ? Elles ont un coulis dans la gorge 🍅', 'Que dit un balai à un autre balai ? « Tu me ramasses ? » 🧹', 'Quel est le comble pour un astronome ? D\'avoir la tête dans les étoiles et les pieds sur terre ✨', 'Pourquoi le chat va à l\'école ? Pour apprendre à miauler plus fort 🐈', 'Que dit un zéro à un autre zéro ? « On forme un joli couple, non ? » 0️⃣', 'Comment appelle-t-on un petit pois qui court ? Un petit pois-chiche en fuite 🫛', 'Pourquoi les éléphants sont gris ? Parce qu\'ils n\'aiment pas la couleur 🐘', 'Que dit un tracteur qui a fini de travailler ? « C\'est pas tout, mais je me retire ! » 🚜', 'Quel est le comble pour un journaliste ? D\'avoir un scoop… et de le laisser fondre 📰', 'Que dit un T-shirt à un pantalon ? « On est faits l\'un pour l\'autre ! » 👕', 'Pourquoi le serpent n\'a pas de bras ? Parce qu\'il est sans manches 🐍', 'Comment appelle-t-on un pirate qui dort ? Un pirate-ronfleur 🏴‍☠️', 'Que dit un bonbon qui se fait croquer ? « Aïe, ça fait mal ! » 🍬', 'Pourquoi le café déteste le lundi ? Parce qu\'il n\'est pas encore passé 😴', 'Qu\'est-ce que dit un zombie en cuisine ? « Je suis mort de faim ! » 🧟', 'Pourquoi les artistes aiment l\'ananas ? Parce qu\'il est pique-assiette 🍍', 'Que dit une pomme à une poire ? « On est toutes les deux des fruits de la passion ! » 🍎', 'Pourquoi les robots n\'ont jamais froid ? Ils ont toujours un processeur au chaud 🤖', 'Que fait un rhinocéros dans une boutique de porcelaine ? Du bruit, beaucoup de bruit 🦏', 'Quel est le comble pour un musicien ? De ne pas avoir de bol pour la fanfare 🎺', 'Comment appelle-t-on un oiseau qui a peur ? Un oiseau-frissons 🐤', 'Pourquoi les nuages ne payent pas d\'impôts ? Parce qu\'ils vivent à crédit… de pluie 🌧️', 'Qu\'est-ce qu\'un crabe qui ne partage pas ? Un crabe égoïste 🦀', 'Quel est le comble pour un électricien ? De perdre les pédales 💡', 'Pourquoi le vampire a mauvaise haleine ? À cause de l\'ail… de nuit 🧛', 'Comment appelle-t-on un chien qui fait de la magie ? Un labra-cadabra 🐶', 'Que dit un biscuit à un autre biscuit ? « On est trop craquants ensemble ! » 🍪', 'Pourquoi les fourmis n\'ont pas de voiture ? Elles préfèrent le covoiturage à 100 000 🐜', 'Quel est le comble pour un mécanicien ? De tomber en panne d\'inspiration 🔧', 'Que dit un feu rouge à un feu vert ? « Ne me regarde pas, je me change ! » 🚦', 'Pourquoi les fleurs sont jalouses ? Parce que les abeilles butinent ailleurs 🌸', 'Que dit une poule à son coq ? « T\'es qu\'un cocorico ! » 🐓', 'Comment appelle-t-on une grenouille qui danse ? Une grenouille-disco 🐸', 'Pourquoi les skieurs aiment les légumes ? À cause du chou-fleur de la montagne 🏔️', 'Quel est le comble pour un menuisier ? De se faire planter par son rabot 🪚', 'Que dit un parapluie à un autre ? « Quelle douche ! » ☔', 'Pourquoi les pandas sont noir et blanc ? Parce qu\'ils n\'ont jamais su choisir 🐼', 'Comment appelle-t-on un chat qui fait du ski ? Un ski-miaou 🎿', 'Que dit un nuage à un autre nuage ? « Je suis dans la lune ! » 🌥️', 'Pourquoi les kangourous sont forts en maths ? Ils font des bonds en avant 🦘', 'Quel est le comble pour un plombier ? D\'avoir toujours un tuyau 🚰', 'Que fait un geek quand il pleure ? Il envoie une larme-mail 📧', 'Pourquoi le téléphone est triste ? Il n\'a plus de batterie… ni de réseau amical 📱', 'Comment appelle-t-on un marin qui a perdu son bateau ? Un marin d\'eau douce 🚢', 'Que dit une chaussette à une chaussure ? « Je suis à tes pieds ! » 🧦', 'Pourquoi les dauphins sont super doués ? Parce qu\'ils ont toujours une bonne nage 🐬', 'Quel est le comble pour un boulanger ? De se prendre un râteau… à la farine 🍞', 'Que dit un lit à une couverture ? « Tu me couvres de bisous ! » 🛏️', 'Pourquoi les tortues sont lentes ? Elles préfèrent la vie à petit pas 🐢', 'Quel animal est toujours à l\'heure ? Le coq, il a toujours le réveil 🐓', 'Que fait un lézard au soleil ? Il se la coule douce 🦎', 'Comment appelle-t-on un canard qui fait de la boxe ? Un coin-coin KO 🦆', 'Pourquoi les ordinateurs ont chaud ? À cause des fenêtres ouvertes 🪟', 'Quelle est la couleur préférée des nuages ? Le gris-bleu, ça pleut 🎨', 'Que dit un thermomètre à un autre ? « Je monte, tu descends ? » 🌡️', 'Pourquoi le maçon est toujours calme ? Il garde son sang-froid… et son mortier 🧱', 'Que dit une framboise à une fraise ? « Tu vois la vie en rouge aussi ? » 🍓', 'Quel est le sport préféré des fantômes ? Le basket-boo 🏀', 'Pourquoi les dromadaires sont heureux ? Ils ont une bosse du bonheur 🐪', 'Comment appelle-t-on un agneau qui fait du karaté ? Un agneau-ceinture noire 🐑', 'Que dit un hibou à une souris ? « Je te vois de nuit ! » 🦉', 'Pourquoi les arbres sont bons en informatique ? Ils ont plein de branches 🌳', 'Quel est le comble pour un tapissier ? De se retrouver au pied du mur 🛋️', 'Que dit un homard à un autre ? « Rouge de plaisir ! » 🦞', 'Pourquoi le boulanger est toujours de bonne humeur ? Il n\'a jamais la pâte molle 🥖', 'Comment appelle-t-on un oiseau qui danse ? Un oiseau-rythme 🕊️', 'Que dit un fantôme dans un ascenseur ? « Ça monte et ça descend, c\'est la hantise ! » 🛗', 'Pourquoi le chapeau est calme ? Il garde toujours la tête froide 🎩', 'Que dit la lune au soleil ? « Tu brilles, mais moi je fais le soir ! » 🌙', 'Quel est le comble pour un pêcheur ? De ne jamais prendre de congé de pêche 🎣', 'Pourquoi le sel est jaloux du poivre ? Parce qu\'il est toujours de côté 🧂', 'Comment appelle-t-on une souris qui a un rhume ? Une souris-atchoum 🐭', 'Que dit une araignée sur Internet ? « J\'adore surfer sur la toile ! » 🕷️', 'Quel est le comble pour un Réunionnais ? De ne pas avoir mis un coup de piment dans son sourire 🌶️', 'Pourquoi les Réunionnais n\'ont jamais froid ? Ils ont toujours le cari qui chauffe 🍛', 'Qu\'est-ce qu\'un Réunionnais qui perd son rougail ? Un homme à moitié perdu 🌴', 'Pourquoi le volcan est de mauvaise humeur ? Parce qu\'on lui fait toujours cracher le morceau 🌋', 'Que dit le piton à la brume ? « Tu me caches, mais je reste au-dessus de tout ! » ⛰️', 'Pourquoi les poissons adorent La Réunion ? Parce qu\'il y a du lagon à l\'âme 🐠', 'Que dit le zourit au bonbon piment ? « T\'es chaud, toi ! » 🌶️'];
const NOIR = ['Mon grand-père me disait toujours : « Un jour, tout ça sera à toi ». Aujourd\'hui, c\'est le cimetière 🪦', 'J\'ai dit à mon médecin que j\'avais des trous de mémoire. Il m\'a dit : « Depuis quand ? » — « Depuis quand quoi ? »', 'Les cimetières, c\'est le seul endroit où personne ne se plaint du service 🪦', 'Mon réveil sonne à 6h. Mon voisin aussi. Mais lui, c\'est son dernier 💀', 'Le croque-mort a dit au client : « Revenez quand vous voulez, on a toujours de la place » ⚰️', 'La vie est comme un bon repas : ça finit toujours à la fin, et c\'est l\'addition qui fait mal 💸', 'Je ne crains pas la mort. J\'ai juste pas envie d\'être là quand elle arrive 😅', 'Hier, j\'ai vu un squelette qui jouait au poker. Il n\'avait pas de chair, mais il avait du cran 💀', 'Mon psy dit que je suis mort de rire. Je lui ai répondu : « Pas encore, docteur » 🧠', 'Au cimetière, y\'a un bon fond de commerce : les clients sont fidèles à vie ⚰️', 'Les moutons comptent les moutons pour s\'endormir. Les bouchers, eux, dorment très bien 🐑', 'J\'ai planté un cadavre dans mon jardin pour voir ce qui allait pousser. Rien, mais les voisins se posent des questions 🌱', 'Un fantôme, c\'est un mort qui n\'a pas compris qu\'il fallait quitter la fête 👻', 'Le plus long CDD du monde, c\'est la vie : fin de contrat garantie 📄', 'J\'ai dit à mon ami que la mort, c\'est comme une grasse matinée éternelle. Il a fait la grimace, il avait un enterrement 😴', 'Pourquoi les squelettes ne vont pas à la fête ? Parce qu\'ils n\'ont personne avec qui danser… ni de corps pour ça 🦴', 'Un croque-mort est toujours de bonne humeur : les affaires lui tombent dessus à pic ⚰️', 'Y\'a deux types de personnes : ceux qui finissent leurs phrases et ceux qui… 💀', 'Mon chat m\'a regardé avec amour toute la nuit. Il attendait juste que je ne bouge plus 🐱', 'Les pompes funèbres m\'ont appelé : « Vous avez gagné un séjour de longue durée ! » ⚰️', 'Un tombeau, c\'est un appartement sans loyer, mais avec très peu de voisins qui se plaignent 🪦', 'Le jour où j\'ai appris que j\'étais allergique à la mort, j\'ai décidé de ne plus jamais m\'en approcher 🤧', 'Je voulais être enterré avec mon smartphone. Mais personne n\'aime le réseau là-bas 📵', 'La vie, c\'est comme un jeu vidéo : à la fin, y\'a un game over, et pas de bouton « rejouer » 🎮', 'Le bon côté d\'être mort ? Plus jamais de lundi 📅', 'Ma grand-mère disait : « Dans la vie il faut tout essayer, sauf l\'inceste et la danse folklorique ». Elle est morte avant la fin de la danse 💃', 'Pourquoi les morts ne racontent pas de blagues ? Ils n\'ont plus le sens de l\'humour… ni du reste 😅', 'J\'aime bien mes voisins du dessus : ils sont tellement silencieux depuis l\'enterrement 🤫', 'Un homme demande à la mort : « Tu me prends quand ? » — « Quand j\'aurai fini mon café. » ☕', 'Un type entre à l\'hôpital : « Docteur, j\'ai peur de mourir ». — « Rassurez-vous, vous êtes déjà en retard sur le planning » 🏥', 'Un pessimiste voit le verre à moitié vide. Un optimiste le voit à moitié plein. Le croque-mort, lui, voit déjà le cercueil 🥛', 'Quel est le point commun entre un cimetière et un cinéma ? Beaucoup de gens, mais personne ne bouge 🎬', 'Mon voisin est vampire : il dort le jour, sort la nuit et il a des dents. Bref, un voisin parfait 🧛', 'J\'ai appelé les pompes funèbres : « Vous faites les livraisons à domicile ? » — « Seulement les départs » 🚐', 'Ils ont enterré le comptable. Même mort, il a demandé un reçu 🧾', 'On a demandé au zombie ce qu\'il faisait dans la vie. Il a répondu : « Pas grand-chose, je suis un peu à la retraite de l\'au-delà » 🧟', 'Le médecin m\'a dit : « Je vous donne six mois ». J\'ai répondu : « Et pour le reste de ma vie ? » 🏥', 'Le jour de mon enterrement, je voudrais qu\'il pleuve : au moins, les gens auraient une bonne raison de pleurer ☔', 'Ma maison est hantée. Le fantôme paie quand même le loyer, c\'est mieux que mon dernier locataire 🏠', 'J\'ai vendu mon âme au diable. Il m\'a rappelé pour dire que le produit n\'était pas conforme 😈', 'La mort, c\'est la seule personne qui est toujours ponctuelle 🕐', 'Mon testament est simple : je lègue tout ce que j\'ai à ceux qui me doivent de l\'argent 📜', 'Les fantômes disent que la vie n\'est pas rose. Ils disent aussi que la mort, c\'est blanc 👻', 'Pourquoi les vampires ne tombent jamais malades ? Ils ont déjà tout… sauf du sang 🧛', 'Quel est le comble pour un fossoyeur ? De se retrouver dans le trou 🕳️', 'Le fossoyeur et le menuisier sont associés : ils bossent tous les deux pour la fin 🪵', 'L\'optimiste dit : « Ça ne peut pas être pire ». Le pessimiste répond : « Si, ça peut », et la vie lui donne raison 😬', 'Un squelette dans le placard, c\'est mieux qu\'une dette dans la boîte aux lettres 📬', 'On ne meurt qu\'une fois, mais on reste mort longtemps ⏳', 'Un homme annonce à sa femme qu\'il va mourir demain. Elle répond : « Tant mieux, j\'ai réservé le traiteur » 🍽️'];
const QUIZ = [['Quelle est la capitale de l\'Australie ?','Canberra','Sydney'],['Combien de cœurs a une pieuvre ?','3','1'],['Quel est le plus grand océan ?','Pacifique','Atlantique'],['Quel animal est le plus rapide sur terre ?','Le guépard','Le lion'],['Combien y a-t-il de continents (classique) ?','7','5'],['Quelle planète est la plus proche du Soleil ?','Mercure','Vénus'],['La Réunion est une île de l\'océan…','Indien','Atlantique'],['Quel est le point culminant de La Réunion ?','Piton des Neiges','Piton de la Fournaise'],['Combien de joueurs sur le terrain pour une équipe de foot ?','11','9'],['Quel pays a inventé les Jeux olympiques ?','La Grèce','L\'Italie'],['Combien de secondes dans une heure ?','3 600','360'],['Quel est le plus grand mammifère ?','La baleine bleue','L\'éléphant'],['Quel animal tue le plus d\'humains par an ?','Le moustique','Le requin'],['En quelle année le Titanic a-t-il coulé ?','1912','1898'],['Quel élément chimique a pour symbole « Au » ?','L\'or','L\'argent'],['Combien d\'os a un adulte (environ) ?','206','106'],['Quelle est la plus grande planète du système solaire ?','Jupiter','Saturne'],['Quel est le plus petit pays du monde ?','Le Vatican','Monaco'],['Qui a peint la Joconde ?','Léonard de Vinci','Michel-Ange'],['Combien de dents a un adulte (dents de sagesse comprises) ?','32','28'],['Quel est le fruit qui contient le plus d\'eau ?','La pastèque','La banane'],['Quel est le plus long fleuve de France ?','La Loire','La Seine'],['Quelle langue compte le plus de locuteurs natifs ?','Le mandarin','L\'anglais'],['Combien de côtés a un hexagone ?','6','5'],['Quel océan borde l\'est de La Réunion ?','L\'océan Indien','L\'Atlantique'],['Quelle est la couleur du sang des poulpes ?','Bleue','Rouge'],['Combien de pattes a une araignée ?','8','6'],['Quel animal dort debout ?','Le cheval','Le chat'],['Quel est l\'animal le plus lent du monde ?','Le paresseux','La tortue'],['Combien y a-t-il de joueurs dans une équipe de volley sur le terrain ?','6','5'],['Qui a écrit « Les Misérables » ?','Victor Hugo','Émile Zola'],['Combien de minutes dure un match de foot (hors prolongations) ?','90','80'],['Quel est le plus haut sommet du monde ?','L\'Everest','Le Mont Blanc'],['Quelle est la monnaie du Japon ?','Le yen','Le yuan'],['Quel gaz respire-t-on principalement dans l\'air ?','L\'azote','L\'oxygène'],['Combien de lettres dans l\'alphabet français ?','26','24'],['Quelle est la capitale du Japon ?','Tokyo','Kyoto'],['Dans quel pays se trouve la tour de Pise ?','En Italie','En Espagne'],['Quel est l\'organe le plus lourd du corps humain ?','La peau','Le foie'],['Quel animal est le symbole de l\'Australie ?','Le kangourou','Le koala'],['Qui a découvert l\'Amérique en 1492 ?','Christophe Colomb','Magellan'],['Quel est le plus grand désert chaud du monde ?','Le Sahara','Le Gobi'],['Combien de couleurs dans l\'arc-en-ciel ?','7','5'],['Quelle boisson est la plus bue au monde après l\'eau ?','Le thé','Le café'],['Quel est le nom du célèbre volcan actif de La Réunion ?','Le Piton de la Fournaise','Le Piton des Neiges'],['Combien font 7 × 8 ?','56','54'],['Quelle est la plus grande île du monde ?','Le Groenland','Madagascar'],['Quel pays a la forme d\'une botte ?','L\'Italie','L\'Espagne'],['Quelle partie du corps n\'a pas de vaisseaux sanguins ?','La cornée','Le cœur'],['Combien de planètes dans le système solaire ?','8','9'],['Quel est le métal liquide à température ambiante ?','Le mercure','Le plomb'],['Quelle est la capitale du Brésil ?','Brasilia','Rio de Janeiro'],['D\'après la légende, comment est mort le poète grec Eschyle ?','Une tortue lui est tombée sur la tête','Il s\'est noyé'],['Quelle substance a rendu radioactifs les carnets de Marie Curie ?','Le radium','Le plomb'],['Quel est le seul mammifère capable de voler vraiment ?','La chauve-souris','L\'écureuil volant'],['Combien de temps vit en moyenne une mouche adulte ?','Environ un mois','Un an'],['Combien de vies a un chat (d\'après le dicton) ?','9','7'],['Quel animal est célèbre pour faire « le mort » ?','L\'opossum','Le tigre'],['Quelle fête mexicaine célèbre les morts avec des crânes colorés ?','El Día de los Muertos','Carnaval'],['Quel oiseau est le symbole de la mort dans beaucoup de cultures ?','Le corbeau','La colombe'],['Combien de personnes meurent de la foudre en moyenne dans le monde (ordre de grandeur) ?','Plusieurs milliers par an','Quelques-unes par an'],['Si tu te vois mourir dans un rêve, que dit la légende ?','Que tu mourras vraiment (c\'est faux !)','Que tu gagneras au loto'],['Quelle est la cause de décès la plus ridicule : mourir d\'un coup de pied de cheval ou d\'une noix de coco ?','Les deux existent, bravo !','Aucune'],['Quelle est la meilleure façon d\'éviter la mort selon l\'humour noir ?','Ne pas naître','Faire du sport'],['Quel est le plus long CDD du monde selon l\'humour noir ?','La vie','Le stage'],['Que dit un mort sur son lit de mort selon la blague ?','« Je reviens dans cinq minutes »','« J\'ai faim »'],['Comment s\'appelle le métier de celui qui prépare les corps avant l\'enterrement ?','Thanatopracteur','Pâtissier'],['Quelle phrase a-t-on le plus entendue avant une chute d\'avion selon la blague ?','« Regarde, il y a un nuage ! »','« À table ! »'],['Si la vie te donne des citrons, que dit l\'humour noir ?','Fais-en une grenade','Fais de la limonade'],['Qui est toujours à l\'heure selon l\'humour noir ?','La mort','Le facteur'],['Quel est le point commun entre un cimetière et une bibliothèque ?','Le silence est exigé','Les croissants'],['Combien de morts dans un cimetière se plaignent du service ?','Aucun','Tous'],['Quelle est la dernière chose qu\'un squelette perd ?','Le sens de l\'humour (il n\'en a jamais eu)','Ses clés'],['Quel animal gagne toujours à cache-cache selon l\'humour noir ?','Le caméléon','Le chat'],['Que dit un fantôme à un autre fantôme au bar ?','« Tu veux un verre ? Ah non, on n\'a pas de corps ! »','« Santé ! »'],['Quelle est la différence entre un pessimiste et un croque-mort ?','Le croque-mort est payé pour son pessimisme','Aucune'],['Pourquoi le zombie est mauvais en cuisine ?','Il met trop de cervelle dans le plat','Il oublie le sel'],['Quel est le sport préféré des vampires ?','Le base-ball (à cause de la batte)','Le foot'],['Pourquoi les fantômes sont-ils mauvais menteurs ?','On voit à travers','Ils bégaient']];
async function viewDetente(tab) {
  stopPoll(); st.view = 'detente'; st.dtTab = tab || st.dtTab || 'mem';
  const T = st.dtTab;
  app.innerHTML = `<div>${head()}<div class="eyebrow">${IC.flame}<span>Détente</span></div><h1>On se <em>détend</em> 🎮</h1>
    <p class="mut">Le service est fini ? Prends 2 minutes pour souffler. Que du fun, zéro hygiène !</p>
    <div class="seg" style="margin:14px 0"><button data-dt="mem" class="${T === 'mem' ? 'on' : ''}">Mémoire</button><button data-dt="quiz" class="${T === 'quiz' ? 'on' : ''}">Quiz</button><button data-dt="joke" class="${T === 'joke' ? 'on' : ''}">Blague</button><button data-dt="ref" class="${T === 'ref' ? 'on' : ''}">Réflexe</button><button data-dt="de" class="${T === 'de' ? 'on' : ''}">Dés</button></div>
    <div id="dt" class="stack"></div>${nav('detente')}</div>`;
  bindNav();
  app.querySelectorAll('[data-dt]').forEach((b) => b.onclick = () => viewDetente(b.dataset.dt));
  const box = $('#dt');
  if (T === 'ref') {
    let t0 = 0, tm = null, best = +(localStorage.getItem('pm_ref') || 0);
    box.innerHTML = `<div class="card stack" style="padding:16px;text-align:center"><b>Réflexe : clique dès que ça devient vert !</b><button id="rf" style="height:160px;border:0;border-radius:16px;font-size:20px;font-weight:800;background:#444;color:#fff">Appuie pour commencer</button><small class="mut" id="rb">${best ? 'Record : ' + best + ' ms' : ''}</small></div>`;
    const rf = $('#rf'); let state = 0;
    rf.onclick = () => {
      if (state === 0) { state = 1; rf.style.background = '#c0392b'; rf.textContent = 'Attends…'; tm = setTimeout(() => { state = 2; rf.style.background = '#2ecc71'; rf.textContent = 'CLIQUE !'; t0 = Date.now(); }, 1500 + Math.random() * 3000); }
      else if (state === 1) { clearTimeout(tm); state = 0; rf.style.background = '#444'; rf.textContent = 'Trop tôt ! Rejoue'; }
      else { const ms = Date.now() - t0; state = 0; rf.style.background = '#444'; rf.textContent = ms + ' ms ! Rejouer'; if (!best || ms < best) { best = ms; try { localStorage.setItem('pm_ref', ms); } catch (e) {} $('#rb').textContent = 'Nouveau record : ' + ms + ' ms 🏆'; } }
    };
    return;
  }
  if (T === 'de') {
    box.innerHTML = `<div class="card stack" style="padding:20px;text-align:center"><div id="dd" style="font-size:72px">🎲</div><div class="row" style="justify-content:center;flex-wrap:wrap"><button class="btn" id="d6">Dé 6</button><button class="btn ghost" id="pf">Pile ou face</button><button class="btn ghost" id="d100">1 à 100</button></div><small class="mut" id="dr"></small></div>`;
    const sh = (txt, fn) => { const el = $('#dd'); let n = 0; const iv = setInterval(() => { el.textContent = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'][Math.floor(Math.random() * 6)]; if (++n > 8) { clearInterval(iv); fn(); } }, 70); };
    $('#d6').onclick = () => sh('', () => { const r = 1 + Math.floor(Math.random() * 6); $('#dd').textContent = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'][r - 1]; $('#dr').textContent = 'Tu as fait ' + r; });
    $('#pf').onclick = () => sh('', () => { const r = Math.random() < 0.5; $('#dd').textContent = r ? '🪙' : '🌀'; $('#dr').textContent = r ? 'Pile !' : 'Face !'; });
    $('#d100').onclick = () => sh('', () => { $('#dd').textContent = '🎯'; $('#dr').textContent = 'Nombre : ' + (1 + Math.floor(Math.random() * 100)); });
    return;
  }
  if (T === 'joke') {
    box.innerHTML = `<div class="card stack" style="padding:20px;text-align:center"><div style="font-size:44px">😄</div><p class="mut">L'IA cherche une blague…</p></div>`;
    if (!st.aiJ) { const r = await api('fun_jokes'); st.aiJ = r.ok && r.items && r.items.length ? r.items : []; }
    if (st.view !== 'detente' || st.dtTab !== 'joke') return;
    const ai = st.aiJ.length > 0, ALL = ai ? st.aiJ : JOKES.concat(NOIR); if (!st.jdeck || !st.jdeck.length || st.jdeckAi !== ai) { st.jdeckAi = ai; st.jdeck = ALL.map((x, k) => k).sort(() => Math.random() - 0.5); } const j = ALL[st.jdeck.pop()];
    box.innerHTML = `<div class="card stack" style="padding:20px;text-align:center"><div style="font-size:44px">😄</div><p style="font-size:17px;line-height:1.5">${esc(j)}</p><button class="btn" id="nj">Une autre !</button>${ai ? '<small class="mut">🤖 Blague créée par l\'IA</small>' : ''}</div>`;
    $('#nj').onclick = () => viewDetente('joke');
  } else if (T === 'quiz') {
    box.innerHTML = `<div class="card stack" style="padding:20px;text-align:center"><div style="font-size:44px">🧠</div><p class="mut">L'IA prépare tes questions…</p></div>`;
    if (!st.aiQ) { const r = await api('fun_quiz'); st.aiQ = r.ok && r.items && r.items.length ? r.items : []; st.aiQAt = Date.now(); }
    if (st.view !== 'detente' || st.dtTab !== 'quiz') return;
    const aiq = st.aiQ.length > 0; let i = 0, sc = 0; const order = (aiq ? st.aiQ : QUIZ).slice().sort(() => Math.random() - 0.5).slice(0, 8);
    const show = () => {
      if (i >= order.length) { box.innerHTML = `<div class="card stack" style="padding:20px;text-align:center"><div style="font-size:48px">${sc >= 6 ? '🏆' : sc >= 3 ? '👍' : '🍕'}</div><h2>${sc} / ${order.length}</h2><p class="mut">${sc >= 6 ? 'Bravo, quelle culture !' : sc >= 3 ? 'Pas mal du tout !' : 'Allez, on retente ?'}</p><button class="btn" id="rq">Rejouer</button></div>`; $('#rq').onclick = () => viewDetente('quiz'); return; }
      const q0 = order[i], ops = q0.slice(1).map((t, k) => [t, k === 0]).sort(() => Math.random() - 0.5), q = [q0[0], ops.map((x) => x[0]), ops.findIndex((x) => x[1])];
      box.innerHTML = `<div class="card stack" style="padding:16px"><small class="mut">Question ${i + 1} / ${order.length}${aiq ? ' · 🤖 créée par l\'IA' : ''}</small><b style="font-size:17px">${esc(q[0])}</b>${q[1].map((o, k) => `<button class="btn ghost full" data-k="${k}">${esc(o)}</button>`).join('')}<div id="qr"></div></div>`;
      box.querySelectorAll('[data-k]').forEach((b) => b.onclick = () => {
        const ok = +b.dataset.k === q[2]; if (ok) sc++;
        box.querySelectorAll('[data-k]').forEach((x) => { x.disabled = true; if (+x.dataset.k === q[2]) x.style.borderColor = '#3ecf8e'; });
        if (!ok) b.style.borderColor = '#ff5b5b';
        $('#qr').innerHTML = `<p>${ok ? '✅ Bien joué !' : '❌ Raté !'}</p><button class="btn" id="qn">Suivant</button>`; $('#qn').onclick = () => { i++; show(); };
      });
    };
    show();
  } else {
    const E = ['🐶', '🚀', '🎸', '🦄', '🌈', '⚽', '🐙', '🎲', '🐢', '🌴', '🏄', '🦖', '🎧', '🚗', '🌋', '🐬', '🎮', '🦜', '🍍', '🌺', '🛵', '🦋', '🎯', '🐠'].sort(() => Math.random() - 0.5).slice(0, 8); const deck = E.concat(E).sort(() => Math.random() - 0.5);
    let open = [], found = 0, moves = 0, lock = false;
    box.innerHTML = `<div class="row"><b class="grow">Retrouve les paires</b><small class="mut" id="mv">0 coup</small></div><div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">${deck.map((e, k) => `<button class="card" data-c="${k}" style="aspect-ratio:1;font-size:30px;padding:0;cursor:pointer">❓</button>`).join('')}</div><div id="mr"></div>`;
    box.querySelectorAll('[data-c]').forEach((b) => b.onclick = () => {
      const k = +b.dataset.c; if (lock || open.includes(k) || b.dataset.done) return;
      b.textContent = deck[k]; open.push(k);
      if (open.length === 2) {
        moves++; $('#mv').textContent = moves + ' coups'; lock = true;
        const [a, c] = open, A = box.querySelector(`[data-c="${a}"]`), C = box.querySelector(`[data-c="${c}"]`);
        if (deck[a] === deck[c]) { A.dataset.done = C.dataset.done = '1'; A.style.opacity = C.style.opacity = '.5'; found++; open = []; lock = false; if (found === E.length) $('#mr').innerHTML = `<div class="card stack" style="padding:16px;text-align:center"><div style="font-size:40px">🎉</div><b>Gagné en ${moves} coups !</b><button class="btn" id="rm">Rejouer</button></div>`, $('#rm').onclick = () => viewDetente('mem'); }
        else setTimeout(() => { A.textContent = C.textContent = '❓'; open = []; lock = false; }, 800);
      }
    });
  }
}

async function viewSignal(tab) {
  stopPoll(); st.view = 'signal';
  if (st.demo) return demoNo('signal'); st.sgTab = tab || st.sgTab || 'new';
  app.innerHTML = `<div class="enter">${head()}<p class="mut">Chargement…</p></div>`;
  const j = await api('report_list', { q: { site: st.site } });
  if (j && j.code === 'login') { st.user = null; return viewLogin(); }
  const ct = ((await api('contacts')) || {}).items || []; st.contacts = ct;
  const items = (j.items || []).filter((r) => r.kind === undefined || r.kind === 'panne');
  const stl = { open: 'À réparer', doing: 'En cours' }, photos = [];
  app.innerHTML = `<div>${head(st.sites[st.site].name)}<div class="eyebrow">${IC.flame}<span>Signalement</span></div><h1>Un <em>problème</em> ?</h1>
    <div class="seg" style="margin:14px 0"><button data-sg="new" class="${st.sgTab === 'new' ? 'on' : ''}">Signaler</button><button data-sg="list" class="${st.sgTab === 'list' ? 'on' : ''}">À réparer (${items.length})</button></div>
    ${st.sgTab === 'new' ? `<div class="banner" style="border-color:var(--gold)">📞 <b>Pense à appeler ton responsable</b> pour le prévenir directement, en plus du signalement.${ct.length ? `<div class="row" style="flex-wrap:wrap;margin-top:8px">${ct.map((c) => `<a class="btn small" href="tel:${esc(c.phone)}" style="text-decoration:none">📞 Appeler ${esc(c.name.split(' ')[0])}</a>`).join('')}</div>` : ''}</div><form id="sgf" class="stack" style="margin-top:12px"><div><label>Type</label><select id="sk"><option value="panne">🛠 Matériel en panne / à réparer</option><option value="incident">⚠️ Incident (produit, nuisible, accident…)</option></select></div>
      <div><label>Catégorie</label><select id="sc"></select></div>
      <div><label>Que se passe-t-il ?</label><textarea id="sb" maxlength="1000" placeholder="Ex. Le four 2 ne chauffe plus depuis ce soir." required></textarea></div>
      <button type="button" class="btn ghost" id="sp">${IC.cam} Ajouter une photo (obligatoire)</button><div class="hint">1 à 3 photos.</div><div class="err" id="er"></div><button class="btn full">Envoyer le signalement</button></form>`
    : `<div class="stack">${items.map((r) => `<div class="card stack" style="padding:12px 14px"><div class="row"><b class="grow">🛠 ${esc(r.cat || 'Matériel')}</b><span class="tag ${r.status === 'doing' ? 'y' : 'o'}">${stl[r.status] || 'À réparer'}</span></div><div style="white-space:pre-wrap">${esc(r.body)}</div><small class="mut">${esc(r.user_name)} · ${esc(new Date(r.created_at.replace(' ', 'T')).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }))}</small></div>`).join('') || '<div class="banner">Rien à réparer pour le moment 👌</div>'}</div>`}
    <div style="height:20px"></div><button class="btn ghost full" id="sb2">Retour au service</button></div>`;
  $('#sb2').onclick = () => viewService();
  app.querySelectorAll('[data-sg]').forEach((b) => b.onclick = () => viewSignal(b.dataset.sg));
  if (st.sgTab !== 'new') return;
  const fill = () => { $('#sc').innerHTML = SG_CATS[$('#sk').value].map((c) => `<option>${esc(c)}</option>`).join(''); }; fill(); $('#sk').onchange = fill;
  const lab = () => { $('#sp').innerHTML = photos.length ? `${IC.cam} ${photos.length} photo${photos.length > 1 ? 's' : ''} ✓ — en ajouter une autre` : `${IC.cam} Ajouter une photo (obligatoire)`; };
  $('#sp').onclick = () => { if (photos.length >= 3) { $('#er').textContent = '3 photos maximum.'; return; } const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.setAttribute('capture', 'environment'); f.onchange = () => { [...f.files].forEach((x) => { if (!freshPhoto(x)) { alert(PHOTO_MSG); return; } if (photos.length < 3) photos.push(x); }); lab(); }; f.click(); };
  $('#sgf').onsubmit = async (e) => {
    e.preventDefault(); const er = $('#er'); er.textContent = '';
    if (!photos.length) { er.textContent = 'Ajoute au moins une photo.'; return; }
    const fd = new FormData(); fd.append('site', st.site); fd.append('kind', $('#sk').value); fd.append('cat', $('#sc').value); fd.append('body', $('#sb').value); photos.forEach((x) => fd.append('photos[]', x));
    const r = await api('report_create', { body: fd });
    if (!r.ok) { er.textContent = r.error; return; }
    app.innerHTML = `<div class="enter">${head()}<div style="text-align:center;padding:40px 10px"><div style="font-size:64px">✅</div><h1>Signalement <em>envoyé</em></h1><p class="mut">Ton gérant est prévenu. Merci d'avoir signalé !</p><div class="banner" style="border-color:var(--gold);text-align:left;margin-bottom:14px">📞 <b>Appelle aussi ton responsable maintenant</b> pour le prévenir directement : il pourra réagir plus vite.${(st.contacts || []).length ? `<div class="row" style="flex-wrap:wrap;margin-top:8px">${st.contacts.map((c) => `<a class="btn small" href="tel:${esc(c.phone)}" style="text-decoration:none">📞 Appeler ${esc(c.name.split(' ')[0])}</a>`).join('')}</div>` : ''}</div><button class="btn full" id="ok">Retour au service</button></div></div>`;
    $('#ok').onclick = () => viewService();
  };
}
// ---------- mon suivi ----------
const IVL = { entretien: ['Entretien', 'var(--gold)'], positif: ['Point positif', 'var(--ok)'], amelioration: ['À améliorer', 'var(--or)'], autre: ['Note', '#aaa'] };
async function viewSuivi(month) {
  stopPoll(); st.view = 'suivi'; if (month) st.fm = month;
  if (st.demo) return demoNo('suivi');
  app.innerHTML = `<div class="enter">${head()}<p class="mut">Chargement…</p></div>`;
  const j = await api('my_follow', { q: st.fm ? { month: st.fm } : {} });
  if (j && j.code === 'login') { st.user = null; return viewLogin(); }
  const nv = st.access ? nav('suivi') : '<button class="btn ghost" id="bk" style="margin-top:14px">Retour</button>';
  if (!j.ok) { app.innerHTML = `<p class="err">${esc(j.error)}</p>${nv}`; if (st.access) bindNav(); else $('#bk').onclick = init; return; }
  st.fm = j.month; const [y, m] = j.month.split('-'), lab = new Date(+y, +m - 1, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const sh = (n) => { const d = new Date(+y, +m - 1 + n, 1); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); };
  const me = j.me || { days: 0, tasks: 0, finished: 0, temps: 0, deliveries: 0, oil: 0, plan_min: 0 };
  const nxt = j.interviews.map((x) => x.next_day).filter((d) => d && d >= j.today).sort()[0];
  const box = (n, l) => `<div class="card" style="padding:12px;text-align:center"><div style="font-size:28px;font-weight:800;color:var(--gold)">${n}</div><small class="mut">${l}</small></div>`;
  app.innerHTML = `<div>${head()}<div class="eyebrow">${IC.flame}<span>Mon suivi</span></div><h1>Mon <em>mois</em></h1>
    <div class="row" style="margin:12px 0"><button class="btn ghost small" id="fp" aria-label="Mois précédent">‹</button><b class="grow" style="text-align:center;text-transform:capitalize">${esc(lab)}</b><button class="btn ghost small" id="fn" aria-label="Mois suivant">›</button></div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">${box(me.days, 'jours d\'activité')}${box(me.tasks, 'tâches faites')}${box(me.finished, 'parts validées')}${box(me.temps, 'relevés °C')}${box(me.deliveries, 'livraisons')}${box(me.oil, 'huile / friteuse')}</div>
    ${nxt ? `<div class="banner" style="margin-top:12px">📅 <b>Prochain entretien :</b> ${esc(new Date(nxt + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }))}</div>` : ''}
    <h2 style="margin-top:18px">Mes entretiens</h2><div class="stack">${j.interviews.map((x) => `<div class="card stack" style="padding:12px 14px"><div class="row"><b class="grow" style="color:${(IVL[x.kind] || IVL.autre)[1]}">${(IVL[x.kind] || IVL.autre)[0]}</b><small class="mut">${esc(new Date(x.day + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }))}</small></div><div style="white-space:pre-wrap">${esc(x.note)}</div></div>`).join('') || '<div class="banner">Pas encore de note d\'entretien. Elles apparaîtront ici après ton point avec ton responsable.</div>'}</div>
    <div class="card row" style="margin-top:18px;padding:12px 14px"><div class="grow"><b>Affichage simple</b><br><small class="mut">Cache les décorations, la mascotte et les fêtes. Seulement sur ce téléphone.</small></div><button class="btn small ${localStorage.getItem('simple') === '1' ? '' : 'ghost'}" id="smp">${localStorage.getItem('simple') === '1' ? 'Activé' : 'Activer'}</button></div>
    <div style="height:20px"></div>${nv}</div>`;
  $('#smp').onclick = () => { try { localStorage.setItem('simple', localStorage.getItem('simple') === '1' ? '0' : '1'); } catch (e) {} location.reload(); };
  if (st.access) bindNav(); else $('#bk').onclick = init;
  $('#fp').onclick = () => viewSuivi(sh(-1)); $('#fn').onclick = () => viewSuivi(sh(1));
}
// ---------- inventaire (toute l'équipe, sans les prix) ----------
async function viewInventaire() {
  stopPoll(); st.view = 'inv';
  const nv = st.access ? nav('inv') : '<button class="btn ghost" id="bk" style="margin-top:14px">Retour</button>';
  if (st.demo) { app.innerHTML = `<div class="enter">${head()}<p class="mut">Pas disponible en mode essai.</p>${nv}</div>`; if (st.access) bindNav(); else $('#bk').onclick = init; return; }
  app.innerHTML = `<div class="enter">${head()}<p class="mut">Chargement…</p></div>`;
  const j = await api('inv_emp_sheet', { q: { site: st.site } });
  if (j && j.code === 'login') { st.user = null; return viewLogin(); }
  if (!j.ok) { app.innerHTML = `<p class="err">${esc(j.error)}</p>${nv}`; if (st.access) bindNav(); else $('#bk').onclick = init; return; }
  const CN = { boissons: '🥤 Boissons', frais: '🧀 Frais', surgele: '❄️ Surgelé', sec: '🥫 Sec', autre: '📦 Autres' };
  const cats = ['boissons', 'frais', 'surgele', 'sec', 'autre'].filter((c) => j.items.some((i) => i.cat === c));
  const fq = (x) => x == null ? '' : String(x).replace('.', ',');
  const row = (i) => `<div class="card row" data-nm="${esc(i.name.toLowerCase())}" data-c="${esc(i.cat)}" style="padding:10px 12px;gap:10px"><div class="grow" style="font-size:14px">${esc(i.name.split('\n')[0])}</div><input data-s="${esc(i.supplier)}" data-k="${esc(i.nkey)}" data-n="${esc(i.name.split('\n')[0])}" inputmode="decimal" value="${fq(i.qty)}" placeholder="—" style="width:84px;text-align:center;font-size:18px"></div>`;
  const todo = (c) => j.items.filter((i) => i.cat === c && i.qty == null), done = j.items.filter((i) => i.qty != null);
  app.innerHTML = `<div>${head()}<div class="eyebrow"><span>Inventaire</span></div><h1>${esc(j.site_name)}</h1>
    ${j.locked ? '<div class="banner">🔒 <b>Inventaire clôturé</b> : merci à tous, plus rien à modifier.</div>' : ''}
    <div class="banner">Écris combien il en reste. Tu peux mettre des virgules : <b>1,5</b> = un entier + un à moitié entamé. Laisse vide si tu n'as pas compté. Chaque chiffre est enregistré tout de suite, et l'article descend en bas dans « Déjà comptés » : il te reste toujours en haut ce qu'il faut encore compter.</div>
    <input id="iq" placeholder="🔍 Chercher un article" style="margin:12px 0">
    <div id="il">${cats.map((c) => `<div data-sec="${c}"><h2 style="margin-top:16px">${CN[c]}</h2><div class="stack" data-box="${c}">${todo(c).map(row).join('')}</div></div>`).join('') || '<p class="mut">Aucun article pour cette pizzeria pour le moment.</p>'}
    <h2 style="margin-top:22px">✅ Déjà comptés (<span id="idn">${done.length}</span>)</h2><div class="stack" id="idone">${done.map(row).join('')}</div></div>
    <div style="height:20px"></div>${nv}</div>`;
  const sync = () => { app.querySelectorAll('[data-sec]').forEach((s) => s.style.display = s.querySelector('[data-box]').children.length ? '' : 'none'); const n = $('#idn'); if (n) n.textContent = $('#idone').children.length; };
  sync();
  $('#iq').oninput = (e) => { const v = e.target.value.toLowerCase().trim(); app.querySelectorAll('[data-nm]').forEach((d) => d.style.display = !v || d.dataset.nm.includes(v) ? '' : 'none'); };
  if (j.locked) app.querySelectorAll('input[data-k]').forEach((x) => x.disabled = true);
  app.querySelectorAll('input[data-k]').forEach((inp) => inp.onchange = async () => {
    const r = await api('inv_emp_save', { body: { site: st.site, supplier: inp.dataset.s, nkey: inp.dataset.k, name: inp.dataset.n, qty: inp.value } });
    inp.style.outline = r && r.ok ? '2px solid #3c3' : '2px solid #e33'; if (!r || !r.ok) { alert((r && r.error) || 'Pas enregistré, réessaie.'); return; }
    const rw = inp.closest('[data-nm]'); // rempli : l'article descend dans « Déjà comptés » ; vidé : il remonte dans sa catégorie
    setTimeout(() => { if (!rw.isConnected) return; const filled = inp.value.trim() !== ''; const box = filled ? $('#idone') : app.querySelector('[data-box="' + rw.dataset.c + '"]'); if (box && rw.parentNode !== box) { box.appendChild(rw); sync(); } }, 700);
  });
  if (st.access) bindNav(); else $('#bk').onclick = init;
}
// ---------- tutoriel de première ouverture ----------
function tourSlides(role) {
  const sl = [
    ['🍕🔥', 'Yo <em>l\'équipe</em> !', 'Nouvelle appli Pizza Mudio ! À chaque service, on la lance et on déroule : c\'est ce qui nous garde <b>nickel côté hygiène et loi</b>. 1 minute chrono pour tout capter 👇'],
    ['🔗', 'Ton <em>lien</em> magique', 'Pour revenir sur l\'appli, ouvre toujours <b>equipe.pizzamudio.re</b> (le lien d\'invitation ne marche qu\'une fois). Encore mieux : ajoute-la à ton <b>écran d\'accueil</b> 📲 et c\'est un clic.'],
    ['✅', 'Check, check, <em>check</em>', 'Une tâche faite = tu la coches. Nettoyage, rangement, tout y est. Certaines veulent une photo : clique sur l\'appareil 📸 et c\'est réglé.'],
    ['🌡️', 'Températures : <em>d\'abord</em> !', 'Dès le <b>début du service</b>, tu relèves les frigos et le congel. Ça passe au <b>vert</b> ? Parfait 😎 Ça passe au <b>rouge</b> ? Pas de panique, tu choisis ce que tu as fait. <b>Obligatoire</b> à chaque service.'],
    ['🚚', 'Livraison <em>en vue</em> !', 'Un livreur débarque ? Tu notes le fournisseur et tu prends en photo le bon de livraison (ou plusieurs d\'un coup). 10 secondes, c\'est plié.'],
    ['🍟', 'Huile fraîche, friteuse <em>clean</em>', 'Tu changes l\'huile ? Un clic + une photo dans <b>Températures</b>. Y\'a un compte à rebours : <b>7 jours max</b>, après c\'est huile à changer !'],
    ['🏁', 'La ligne <em>d\'arrivée</em>', 'Tes tâches sont faites ? Touche <b>« J\'ai fini mes tâches »</b> : ta part est validée, <b>sans attendre les collègues</b>. Le service se clôture tout seul quand tout est coché. <b>Zéro stress, juste zéro oubli.</b>'],
    ['📅', 'Ton planning <em>dans la poche</em>', 'Tes horaires de la semaine et ton total d\'heures, toujours sous la main. Un changement ? Tu reçois une notif direct 🔔'],
  ];
  if (role === 'manager') sl.push(['🧑‍🍳', 'Mode <em>responsable</em>', 'T\'as les clés : tu vérifies les fins de service et les livraisons, et tu gères le planning de la team.']);
  sl.push(['📲🔔', 'Dernier <em>truc</em> !', 'Active les <b>notifications</b> (obligatoire) et ajoute l\'appli à ton <b>écran d\'accueil</b> : un tap et t\'es dedans. Elle s\'ouvre pendant les services (le planning, lui, tout le temps).']);
  return sl;
}
function showTour(replay) {
  if (document.getElementById('tour')) return;
  const sl = tourSlides(st.user && st.user.role); let i = 0;
  const o = document.createElement('div'); o.id = 'tour'; o.className = 'tour'; document.body.appendChild(o);
  const end = async () => { o.remove(); if (!replay && st.tour) { st.tour = false; await api('tour_done', { body: {} }); } };
  const draw = () => {
    const [em, t, tx] = sl[i], last = i === sl.length - 1;
    o.innerHTML = `<div class="row"><span class="mut" style="font-size:13px;font-weight:800">${i + 1} / ${sl.length}</span><span class="grow"></span>${last ? '' : '<button class="btn ghost small" id="ts">Passer</button>'}</div>
      <div class="sl" key="${i}"><div class="em">${em}</div><h1 style="font-size:30px">${t}</h1><p>${tx}</p></div>
      <div class="dots">${sl.map((_, k) => `<i class="${k === i ? 'on' : ''}"></i>`).join('')}</div>
      ${last ? '<button class="btn ghost" id="tdemo" style="margin-bottom:10px">🧪 Essayer en mode test</button>' : ''}
      <div class="row">${i ? '<button class="btn ghost" id="tb" style="flex:0 0 auto">Retour</button>' : ''}<button class="btn grow" id="tn">${last ? 'Let\'s go 🚀' : 'Suivant'}</button></div>${last ? [...Array(22)].map((_, k) => `<span class="cf" style="left:${(k * 47) % 100}%;animation-delay:${(k % 8) * 0.22}s;animation-duration:${2.6 + (k % 5) * 0.5}s">${['🍕', '🔥', '🎉', '⭐', '🍅', '🧀'][k % 6]}</span>`).join('') : ''}`;
    $('#tn').onclick = () => { if (last) end(); else { i++; draw(); } };
    const tb = $('#tb'); if (tb) tb.onclick = () => { i--; draw(); };
    const ts = $('#ts'); if (ts) ts.onclick = end;
    const td = $('#tdemo'); if (td) td.onclick = async () => { await end(); startDemo(); };
  };
  draw();
}
// ---------- mode essai (rien n'est enregistré) ----------
const nowS = () => { const d = new Date(), p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
let DM = null;
function demoReset() {
  const T = (id, title, photo_req, info) => ({ id, title, info: info || '', photo_req, done: false, by: null, has_photo: false });
  DM = { svc: 'midi', closed: false, meDone: false, tasks: [T(1, 'Nettoyer le plan de travail', false), T(2, 'Dégraisser la hotte', true, 'Exemple : cette tâche demande une photo.'), T(3, 'Vider et laver les poubelles', true), T(4, 'Balayer et laver le sol', false), T(5, 'Plonge (vaisselle + dessous plonge)', false), T(6, 'Ranger la réserve', false)],
    equips: [{ id: 1, name: 'Frigo 1', tmin: 0, tmax: 4, last: null }, { id: 2, name: 'Congélateur', tmin: -25, tmax: -18, last: null }, { id: 3, name: 'Chambre froide', tmin: 0, tmax: 4, last: null }],
    recep: [], oil: null, oilItems: [] };
}
function demoClose() { if (!DM.closed && DM.meDone && DM.tasks.every((t) => t.done) && !(st.user && st.user.tacc && DM.equips.some((e) => !e.last))) DM.closed = true; return DM.closed; }
function demoSite() {
  if (!DM.src || DM.cur === st.site) return;
  if (DM.cur) DM.store[DM.cur] = { tasks: DM.tasks, equips: DM.equips, closed: DM.closed, meDone: DM.meDone };
  const f = DM.src.sites[st.site] || { tasks: [], equips: [] };
  Object.assign(DM, DM.store[st.site] || { tasks: f.tasks.map((t) => ({ ...t, locked: false, done: false, by: null, has_photo: false })), equips: f.equips.map((e) => ({ ...e })), closed: false, meDone: false });
  DM.cur = st.site;
  if (!DM.store[st.site]) { // simule 2 collègues : environ un tiers des tâches sont à toi, le reste réparti au hasard
    const me = (st.user.name || '').split(' ')[0]; let n = 0;
    DM.tasks.forEach((t) => { if (t.locked) return; const r = Math.random(); if (r < 0.34) { t.assignee = me; t.mine_task = true; n++; } else { t.assignee = r < 0.67 ? 'Sanah' : 'Corentin'; t.mine_task = false; } });
    for (const t of DM.tasks) { if (n >= 2) break; if (!t.locked && !t.mine_task) { t.assignee = me; t.mine_task = true; n++; } }
  }
}
async function demoApi(a, o = {}) {
  demoSite();
  const fd = o.body instanceof FormData ? o.body : null, g = (k) => (fd ? fd.get(k) : (o.body || {})[k]);
  const err = (error, code) => ({ ok: false, error, code });
  const miss = () => (st.user && st.user.tacc ? DM.equips.filter((e) => !e.last).map((e) => e.name) : []);
  switch (a) {
    case 'service': return { ok: true, reviewers: [{ id: 1, name: 'Jérôme' }, { id: 2, name: 'Emmanuel' }], ai: !!(DM.src && DM.src.ai), assign: true, svc: DM.svc || 'midi', closed: DM.closed, closed_by: st.user.name, tasks: DM.tasks, temps_missing: miss(), done: DM.tasks.filter((t) => t.done).length, mine: DM.tasks.filter((t) => t.by === st.user.name).length, notices: [{ id: 1, body: 'Exemple de consigne : le four 2 est en panne aujourd\'hui, utilisez le four 1.' }], me_done: DM.meDone, finishers: DM.meDone ? [{ name: st.user.name }] : [] };
    case 'check': {
      if (DM.closed) return err('Service déjà clôturé.');
      const t = DM.tasks.find((x) => x.id === +g('task_id')); if (!t) return err('Tâche introuvable.');
      if (g('done') === '1') {
        if (t.photo_req && !(fd && fd.getAll('photos[]').length >= (t.photos_needed || 1))) return err('Photo(s) obligatoire(s) pour cette tâche.', 'photo_required');
        t.done = true; t.by = st.user.name; t.has_photo = !!(fd && fd.getAll('photos[]').length); t.rv = g('ask_review') ? 'pending' : null; // essai : la demande est simulée
      } else { t.done = false; t.by = null; t.has_photo = false; }
      return { ok: true, closed: demoClose() };
    }
    case 'pass_options': return { ok: true, people: [] };
    case 'chore_postpone': { const k = DM.tasks.findIndex((x) => x.id === +g('task_id')); if (k < 0) return err('Tâche introuvable.'); DM.tasks.splice(k, 1); return { ok: true, to: 'demain' }; }
    case 'finish': {
      if (!DM.tasks.some((t) => t.by === st.user.name)) return err('Coche d\'abord tes tâches.', 'no_tasks');
      if (DM.tasks.some((t) => t.mine_task && !t.done)) return err('Il te reste des tâches à toi à cocher avant de valider.', 'my_tasks_left');
      if (miss().length) return { ok: false, error: 'Relevés de températures obligatoires avant de valider : ' + miss().join(', ') + '.', code: 'temps_required' };
      DM.meDone = true; return { ok: true, closed: demoClose() };
    }
    case 'close': {
      if (DM.tasks.some((t) => !t.done)) return err('Il reste des tâches à cocher.');
      if (miss().length) return { ok: false, error: 'Relevés de températures obligatoires avant la fin de service : ' + miss().join(', ') + '.', code: 'temps_required' };
      DM.closed = true; return { ok: true };
    }
    case 'temps': return { ok: true, equips: DM.equips };
    case 'temp_save': {
      const e = DM.equips.find((x) => x.id === +g('equip_id')); if (!e) return err('Appareil introuvable.');
      const v = parseFloat(String(g('val')).replace(',', '.')); if (isNaN(v) || v < -60 || v > 100) return err('Température invalide.');
      const ok = v >= e.tmin && v <= e.tmax;
      if (!ok && !String(g('action') || '').trim()) return err('Choisissez l\'action corrective.', 'action_required');
      e.last = { val: v, ok, at: nowS().slice(11, 16) }; return { ok: true, in_range: ok };
    }
    case 'oil_info': return { ok: true, items: DM.oilItems.slice(0, 5), last_change: DM.oil, last_clean: null, labels: { change: 'Huile changée et friteuse nettoyée' } };
    case 'oil_save': {
      if (!(fd && fd.get('photo'))) return err('La photo est obligatoire.');
      DM.oil = nowS(); DM.oilItems.unshift({ kind: 'change', user_name: st.user.name, created_at: DM.oil }); return { ok: true };
    }
    case 'recep_today': return { ok: true, items: DM.recep };
    case 'recep_save': {
      if (!String(g('supplier') || '').trim()) return err('Indique le fournisseur.');
      if (!(fd && fd.getAll('photos[]').length)) return err('Photographie le bon de livraison.');
      DM.recep.unshift({ id: Date.now(), supplier: g('supplier'), kind: 'sec', temp: null, ok: 1, user_name: st.user.name, created_at: nowS() }); return { ok: true };
    }
    case 'planning': {
      const sh = []; let id = 1;
      for (let d = 1; d <= 6; d++) {
        sh.push({ id: id++, site: st.site, day: String(d), t_from: '10:30', t_to: '13:30', user_id: 999, name: st.user.name, note: null, changed_at: null });
        sh.push({ id: id++, site: st.site, day: String(d), t_from: '17:30', t_to: d === 6 ? '22:00' : '21:45', user_id: 999, name: st.user.name, note: null, changed_at: d === 3 ? nowS() : null });
      }
      return { ok: true, me: 999, shifts: sh, sites: st.sites, can_edit: false, today: new Date().getDay() || 7 };
    }
    case 'report_list': return { ok: true, items: [], can_edit: false };
    case 'notice_read': return { ok: true };
    default: return { ok: true };
  }
}
async function startDemo() {
  api('demo_start', { body: {} }); // prévient le gérant (réel), avant de passer en mode essai
  let dd = null; try { dd = await api('demo_data'); } catch (e) {}
  stopPoll(); demoReset();
  if (dd && dd.ok) { DM.src = dd; DM.svc = dd.svc; DM.store = {}; DM.cur = null; }
  st.demo = true; st._acc = st.access; st.access = true; st.tgo = '';
  if (!st.sites[st.site]) st.site = Object.keys(st.sites)[0];
  const b = document.createElement('div'); b.id = 'demo';
  b.innerHTML = '<span>🧪 <b>MODE ESSAI</b> : rien n\'est enregistré, teste tout !</span><button id="dx">Quitter l\'essai</button>';
  document.body.appendChild(b); document.body.classList.add('demo');
  $('#dx').onclick = exitDemo;
  viewService();
}
function exitDemo() {
  stopPoll(); st.demo = false; st.access = st._acc; DM = null; D = null;
  const b = document.getElementById('demo'); if (b) b.remove(); document.body.classList.remove('demo');
  document.querySelectorAll('.over,.sheet').forEach((x) => x.remove());
  init();
}
window.viewService = viewService;
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { st.hiddenAt = Date.now(); return; }
  if (st.user && st.user.role === 'staff' && !st.demo && st.hiddenAt && Date.now() - st.hiddenAt > 4 * 3600 * 1000 && !busy && st.view !== 'login') { try { sessionStorage.removeItem('pc'); sessionStorage.removeItem('sch'); } catch (e) {} st.hiddenAt = 0; return route(); } // retour après une longue pause : on redemande la pizzeria
  if (st.view === 'service' && !busy) viewService(true);
});
window.addEventListener('focus', () => { if (st.view === 'service' && !busy) viewService(true); });
window.addEventListener('pageshow', () => { if (st.view === 'service' && !busy) viewService(true); });
document.addEventListener('visibilitychange', () => { if (!document.hidden && st.user && !st.demo) api('state'); });
setInterval(() => { if (!document.hidden && st.user && !st.demo && st.view !== 'service') api('state'); }, 90000); // hors écran Service (qui interroge déjà le serveur) : vérifie quand même s'il y a une nouvelle version
window.addEventListener('online', () => { if (st.view === 'service' && !busy) viewService(true); });
init();

// ---------- « voir comme » : suivre l'écran de l'employé ----------
let lastWhere = '', lastWhereAt = 0, lastRemote = null;
setInterval(async () => {
  if (document.hidden || !st.user || st.demo) return;
  if (st.as) { // le gérant suit l'écran de l'employé
    const r = await api('view_of'); if (!r.ok) return;
    const w = $('#asw'); if (w) w.textContent = r.ago == null ? 'écran inconnu' : r.ago > 90 ? 'hors ligne (vu il y a ' + (r.ago > 3600 ? Math.round(r.ago / 3600) + ' h' : Math.round(r.ago / 60) + ' min') + ')' : '🟢 en direct · écran : ' + (r.v || '?');
    if (r.v && r.ago != null && r.ago <= 90 && r.v !== lastRemote) {
      const go = { service: () => viewService(), temps: () => viewTemps(), recep: () => viewRecep(), plan: () => viewPlanning(), suivi: () => viewSuivi(), detente: () => viewDetente(), inv: () => viewInventaire(), sites: () => viewSites() }[r.v];
      lastRemote = r.v; if (go && r.v !== st.view && !busy) go();
    } else if (r.v) lastRemote = r.v;
    return;
  }
  if (st.user.role === 'admin' || !st.view || st.view === 'login') return;
  if (st.view !== lastWhere || Date.now() - lastWhereAt > 20000) { lastWhere = st.view; lastWhereAt = Date.now(); api('where', { body: { v: st.view } }); }
}, 4000);
