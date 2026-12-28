<?php
require_once __DIR__ . '/config.php';
date_default_timezone_set('Indian/Reunion');

const CORRECTIVE = [
  'Porte mal fermée, refermée',
  'Produits déplacés dans un autre frigo',
  'Dégivrage en cours',
  'Gérant prévenu',
  'Autre action',
];
const DAYS_FR = ['dimanche','lundi','mardi','mercredi','jeudi','vendredi','samedi'];

function db(): PDO {
  static $pdo = null;
  if (!$pdo) {
    $pdo = new PDO(DB_DSN, DB_USER, $GLOBALS['DB_PASS_OVERRIDE'] ?? DB_PASS, [
      PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
      PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
    ]);
  }
  return $pdo;
}
function q(string $sql, array $p = []): PDOStatement { $s = db()->prepare($sql); $s->execute($p); return $s; }
function row(string $sql, array $p = []) { return q($sql, $p)->fetch() ?: null; }
function rows(string $sql, array $p = []): array { return q($sql, $p)->fetchAll(); }
// Actions faites hors réseau : le téléphone les renvoie plus tard avec l'heure à laquelle elles ont été faites ($GLOBALS['qat'])
function qat(): ?int { return $GLOBALS['qat'] ?? null; }
function now(): string { return date('Y-m-d H:i:s', qat() ?? time()); }
function today(): string { return date('Y-m-d', qat() ?? time()); }
function qid_claim(string $qid): bool { // false = déjà reçue (évite les doublons si la réponse s'est perdue)
  try {
    $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
    db()->exec('CREATE TABLE IF NOT EXISTS qdone(qid VARCHAR(60) PRIMARY KEY, at VARCHAR(19))' . ($sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4'));
    q('DELETE FROM qdone WHERE at<?', [date('Y-m-d H:i:s', time() - 3 * 86400)]);
    q('INSERT INTO qdone(qid,at) VALUES(?,?)', [$qid, date('Y-m-d H:i:s')]); $GLOBALS['qid_claimed'] = $qid; return true;
  } catch (Throwable $e) { return false; }
}

function app_ver(): string { static $v = null; if ($v === null) { $t = @file_get_contents(__DIR__ . '/index.html'); $v = ($t && preg_match('~app\.js\?v=(\d+)~', $t, $m)) ? $m[1] : ''; } return $v; }
function jout($d, int $code = 200): void {
  if (is_array($d) && !isset($d['ver'])) $d['ver'] = app_ver();
  if (is_array($d) && !isset($d['aver'])) { static $av = null; if ($av === null) { $t = @file_get_contents(__DIR__ . '/admin.html'); $av = ($t && preg_match('~admin\.js\?v=(\d+)~', $t, $m)) ? $m[1] : ''; } $d['aver'] = $av; } // la version de l'appli : les téléphones se mettent à jour tout seuls
  http_response_code($code);
  header('Content-Type: application/json; charset=utf-8');
  header('Cache-Control: no-store');
  echo json_encode($d, JSON_UNESCAPED_UNICODE);
  exit;
}
function fail(string $msg, int $code = 400, array $extra = []): void { if (!empty($GLOBALS['qid_claimed'])) { try { q('DELETE FROM qdone WHERE qid=?', [$GLOBALS['qid_claimed']]); } catch (Throwable $e) {} $GLOBALS['qid_claimed'] = null; } jout(['ok' => false, 'error' => $msg] + $extra, $code); }

function start_session(): void {
  if (session_status() === PHP_SESSION_ACTIVE) return;
  session_name('eq');
  $sd = DATA_DIR . '/sessions';
  if (!is_dir($sd)) @mkdir($sd, 0770, true);
  if (is_dir($sd) && is_writable($sd)) session_save_path($sd);
  ini_set('session.gc_maxlifetime', '2592000');
  session_set_cookie_params([
    'lifetime' => 0, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax',
    'secure' => !empty($_SERVER['HTTPS']),
  ]);
  session_start();
}
// « Rester connecté » : jeton signé valable 24 h, en plus de la session PHP (qui peut être purgée par l'hébergeur). Il est invalidé si le mot de passe change.
function remember_key(): string {
  $k = (string)setting('remember_key', '');
  if ($k === '') { $k = bin2hex(random_bytes(32)); set_setting('remember_key', $k); }
  return $k;
}
function remember_sig(int $uid, int $ts): string {
  $ph = (string)(row('SELECT pass_hash FROM users WHERE id=?', [$uid])['pass_hash'] ?? '');
  return hash_hmac('sha256', $uid . '.' . $ts . '.' . md5($ph), remember_key());
}
function remember_issue(int $uid): void {
  $ts = time();
  setcookie('eqr', $uid . '.' . $ts . '.' . remember_sig($uid, $ts), ['expires' => $ts + 86400, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => !empty($_SERVER['HTTPS'])]);
}
function remember_clear(): void {
  setcookie('eqr', '', ['expires' => time() - 3600, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => !empty($_SERVER['HTTPS'])]);
}
function remember_restore(): void { // session perdue mais jeton encore valable : on reconnecte la personne
  $c = (string)($_COOKIE['eqr'] ?? ''); if ($c === '' || !preg_match('~^(\d+)\.(\d+)\.([a-f0-9]{64})$~', $c, $m)) return;
  $uid = (int)$m[1]; $ts = (int)$m[2];
  if ($ts > time() + 60 || time() - $ts > 86400) return;
  try { if (!hash_equals(remember_sig($uid, $ts), $m[3])) return; } catch (Throwable $e) { return; }
  $u = row('SELECT id,active,pass_hash FROM users WHERE id=?', [$uid]); if (!$u || !$u['active'] || !$u['pass_hash']) return;
  $_SESSION['uid'] = $uid; $_SESSION['login_ts'] = $ts;
}
function me(): ?array {
  start_session();
  if (empty($_SESSION['uid'])) remember_restore();
  if (empty($_SESSION['uid'])) return null;
  $u = row('SELECT id,email,name,role,active FROM users WHERE id=?', [$_SESSION['uid']]);
  if (!$u || !$u['active']) { $_SESSION = []; return null; }
  if ($u['role'] === 'staff' && time() >= strtotime('2026-12-12 01:00:00')) { // (dès cette nuit, pour ne déconnecter personne en plein service) les employés sont déconnectés chaque nuit à 1 h : plus de connexion restée ouverte (et de tâches réparties) pour quelqu'un qui n'est pas là
    $cut = strtotime(date('Y-m-d') . ' 01:00:00'); if (time() < $cut) $cut -= 86400;
    if ((int)($_SESSION['login_ts'] ?? 0) < $cut) { $_SESSION = []; if (!headers_sent()) remember_clear(); return null; }
  }
  if (!empty($_SESSION['as']) && $u['role'] === 'admin') { // « voir comme » : le gérant voit l'appli exactement comme un employé (lecture seule)
    $t = row("SELECT id,email,name,role,active FROM users WHERE id=? AND active=1 AND role<>'admin'", [(int)$_SESSION['as']]);
    if ($t) { $t['_real'] = $u['name']; if (!empty($_SESSION['act'])) $t['_act'] = 1; else $t['_as'] = 1; return $t; } // « agir comme » : pas de _as, donc l'appli réagit exactement comme pour la personne
    unset($_SESSION['as']);
  }
  return $u;
}
function is_admin(?array $u): bool { return $u && $u['role'] === 'admin'; }

// ---------- réglages ----------
function setting(string $k, $default = null) {
  $r = row('SELECT v FROM settings WHERE k=?', [$k]);
  return $r ? $r['v'] : $default;
}
function set_setting(string $k, string $v): void {
  if (row('SELECT k FROM settings WHERE k=?', [$k])) q('UPDATE settings SET v=? WHERE k=?', [$v, $k]);
  else q('INSERT INTO settings(k,v) VALUES(?,?)', [$k, $v]);
}
function default_hours(): array {
  $w = [['10:30','14:00'], ['17:30','22:30']];
  return ['0' => [], '1' => $w, '2' => $w, '3' => $w, '4' => $w, '5' => $w, '6' => [['17:30','22:00']]];
}
function hours(): array {
  $h = json_decode(setting('hours', ''), true);
  $h = is_array($h) ? $h : default_hours();
  // pizzerias : jamais de service le dimanche ; le samedi, uniquement le service du soir (plages qui commencent à partir de 16h)
  $h['0'] = [];
  $h['6'] = array_values(array_filter((array)($h['6'] ?? []), fn($w) => is_array($w) && isset($w[0]) && (int)$w[0] >= 16));
  return $h;
}
function grace(): int { return (int)setting('grace', 30); }
function hm_ts(string $hm, ?int $base = null): int {
  [$h, $m] = array_map('intval', explode(':', $hm));
  return mktime($h, $m, 0, (int)date('n', $base ?? time()), (int)date('j', $base ?? time()), (int)date('Y', $base ?? time()));
}
function hours_text(): string {
  $out = [];
  foreach ([1,2,3,4,5,6,0] as $d) {
    $w = hours()[(string)$d] ?? [];
    $out[] = ucfirst(DAYS_FR[$d]) . ' : ' . ($w ? implode(' et ', array_map(fn($x) => str_replace(':', 'h', $x[0]) . '–' . str_replace(':', 'h', $x[1]), $w)) : 'fermé');
  }
  return implode(' · ', $out);
}
// ---------- jours de fermeture exceptionnelle (ajoutés par l'admin ou le responsable) ----------
function ensure_closures(): void {
  static $d = false; if ($d) return; $d = true;
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  db()->exec("CREATE TABLE IF NOT EXISTS closures(id $ai, day VARCHAR(10), reason VARCHAR(200) NULL, created_by VARCHAR(100), created_at VARCHAR(19), UNIQUE(day))$tail");
}
function closure_on(string $day): ?array { try { ensure_closures(); return row('SELECT * FROM closures WHERE day=?', [$day]) ?: null; } catch (Throwable $e) { return null; } }
function closure_text(): string { $c = closure_on(today()); return $c ? 'Fermé exceptionnellement aujourd\'hui' . (trim((string)$c['reason']) !== '' ? ' (' . trim($c['reason']) . ')' : '') . '.' : ''; }
// Retourne [accès ok ?, fenêtre courante ou null]
function in_window(?int $at = null): ?array {
  $at = $at ?? time();
  if (closure_on(date('Y-m-d', $at))) return null; // jour de fermeture exceptionnelle
  foreach (hours()[(string)date('w', $at)] ?? [] as $w) {
    if ($at >= hm_ts($w[0], $at) && $at <= hm_ts($w[1], $at)) return $w;
  }
  return null;
}
function access_ok(?array $u): bool {
  if (!$u) return false;
  if (!empty($u['_as'])) return $u['role'] !== 'staff' || in_window(); // « voir comme » : on applique les vraies heures d'accès de l'employé (écran « fermé » comme chez lui)
  if (is_admin($u) || $u['role'] === 'manager') return true; // gérant et responsables : à toute heure
  if (in_window()) return true;
  // tolérance : déjà connecté pendant une plage, on laisse grace() minutes après la fin
  $login = $_SESSION['login_ts'] ?? 0;
  if ($login && !closure_on(today())) {
    foreach (hours()[(string)date('w')] ?? [] as $w) {
      $s = hm_ts($w[0]); $e = hm_ts($w[1]);
      if ($login >= $s && $login <= $e && time() <= $e + grace() * 60) return true;
    }
  }
  return false;
}
function current_svc(): string { return (int)date('G', qat() ?? time()) < 16 ? 'midi' : 'soir'; }

// ---------- services ----------
function service_row(string $site, string $svc, bool $create = true): ?array {
  $r = row('SELECT * FROM services WHERE site=? AND svc=? AND day=?', [$site, $svc, today()]);
  if (!$r && $create) {
    q('INSERT INTO services(site,svc,day,created_at) VALUES(?,?,?,?)', [$site, $svc, today(), now()]);
    $r = row('SELECT * FROM services WHERE site=? AND svc=? AND day=?', [$site, $svc, today()]);
  }
  return $r;
}
function ensure_notices(): void {
  static $done = false; if ($done) return; $done = true;
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  db()->exec("CREATE TABLE IF NOT EXISTS notice_reads(notice_id INT, user_id INT, read_at VARCHAR(19), PRIMARY KEY(notice_id,user_id))$tail");
  db()->exec("CREATE TABLE IF NOT EXISTS notices(id $ai, body VARCHAR(600), user_id INT NULL, target VARCHAR(100), show_banner TINYINT DEFAULT 0, pushed TINYINT DEFAULT 0, expires_at VARCHAR(19) NULL, active TINYINT DEFAULT 1, created_by VARCHAR(100), created_at VARCHAR(19))$tail");
}
function ensure_reports(): void {
  static $done = false; if ($done) return; $done = true;
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  db()->exec("CREATE TABLE IF NOT EXISTS reports(id $ai, site VARCHAR(10), kind VARCHAR(20), cat VARCHAR(40), body TEXT, photo TEXT NULL, user_id INT, user_name VARCHAR(100), status VARCHAR(10) DEFAULT 'open', note VARCHAR(300) NULL, created_at VARCHAR(19), resolved_at VARCHAR(19) NULL, resolved_by VARCHAR(100) NULL)$tail");
}
function ensure_interviews(): void {
  static $done = false; if ($done) return; $done = true;
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  db()->exec("CREATE TABLE IF NOT EXISTS interviews(id $ai, user_id INT NULL, name VARCHAR(100), day VARCHAR(10), kind VARCHAR(20), note TEXT, next_day VARCHAR(10) NULL, created_at VARCHAR(19))$tail");
  try { db()->query('SELECT shared FROM interviews LIMIT 1'); } catch (Throwable $e) { db()->exec('ALTER TABLE interviews ADD COLUMN shared TINYINT DEFAULT 0'); }
}
function ensure_assign(): void {
  static $d = false; if ($d) return; $d = true;
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  db()->exec("CREATE TABLE IF NOT EXISTS svc_presence(id $ai, service_id INT, user_id INT, at VARCHAR(19), UNIQUE(service_id,user_id))$tail");
  db()->exec("CREATE TABLE IF NOT EXISTS help_log(id $ai, helper_id INT, owner_id INT, task_id INT, day VARCHAR(10), at VARCHAR(19))$tail");
  db()->exec("CREATE TABLE IF NOT EXISTS svc_assign(id $ai, service_id INT, task_id INT, user_id INT, UNIQUE(service_id,task_id))$tail");
  if (!setting('assign_pin_col')) { try { db()->exec('ALTER TABLE svc_assign ADD COLUMN pinned TINYINT DEFAULT 0'); } catch (Throwable $e) {} set_setting('assign_pin_col', '1'); } // pinned = tâche passée / échangée à la main : la répartition automatique n'y touche plus
}
// une tâche peut-elle être passée à un collègue ? (pas la plonge, qui tourne toute seule ; pas une tâche réservée à quelqu'un)
function pass_ok_task(array $t, string $site): bool {
  if (!empty($t['only_users'])) return false;
  return !preg_match($site === 'ldb' ? '~plonge~iu' : '~plonge|serpilli~iu', (string)$t['title']);
}
// Répartition au hasard des tâches entre les employés présents (ceux qui ont ouvert la pizzeria pour ce service).
// Stable : une tâche garde son employé tant qu'il est présent ; un nouvel arrivant récupère sa part sur les plus chargés.
function svc_present_ids(int $svid): array { // personnes réellement connectées dans cette pizzeria (pas celles passées plus récemment dans l'autre)
  $present = array_map('intval', array_column(rows("SELECT p.user_id FROM svc_presence p JOIN users u ON u.id=p.user_id WHERE p.service_id=? AND u.active=1 AND u.role='staff'", [$svid]), 'user_id'));
  try {
    return array_values(array_filter($present, fn($uid) => !row('SELECT p2.id FROM svc_presence p2 JOIN services v2 ON v2.id=p2.service_id JOIN services v1 ON v1.id=? AND v1.day=v2.day AND v1.svc=v2.svc AND v1.site<>v2.site JOIN svc_presence p1 ON p1.service_id=v1.id AND p1.user_id=p2.user_id WHERE p2.user_id=? AND p2.at>p1.at', [$svid, $uid])));
  } catch (Throwable $e) { return $present; }
}
function resync_open(string $svc, ?string $exceptSite = null): void { // redistribue tout de suite les tâches de chaque pizzeria dont le service est ouvert
  global $SITES;
  foreach (array_keys($SITES) as $sc) {
    if ($sc === $exceptSite) continue;
    try {
      $svr = service_row($sc, $svc, false); if (!$svr || !empty($svr['closed_at'])) continue;
      $chk = []; foreach (rows('SELECT * FROM checks WHERE service_id=?', [$svr['id']]) as $c) $chk[$c['task_id']] = $c;
      assign_sync((int)$svr['id'], tasks_for($sc, $svc), $chk, []);
    } catch (Throwable $e) {}
  }
}
// Qui fait la plonge ? Celui qui ne l'a pas faite depuis le plus longtemps (jamais fait = en premier) ; à égalité, celui qui l'a le moins faite ces 21 derniers jours ; jamais la même personne que la dernière fois si quelqu'un d'autre est là.
// historique de plonge : pour chaque service des 21 derniers jours, qui l'a VRAIMENT faite (celui qui a coché ; à défaut celui à qui elle était donnée)
function dish_hist(int $svid, string $site0): array {
  ensure_assign();
  $like = $site0 === 'ldb' ? "LOWER(t.title) LIKE '%plonge%'" : "(LOWER(t.title) LIKE '%plonge%' OR LOWER(t.title) LIKE '%serpilli%')";
  $from = date('Y-m-d', strtotime(today() . ' 12:00:00 -21 days'));
  return rows("SELECT COALESCE(c.user_id, a.user_id) uid, v.id vid, v.day, v.svc, t.title FROM svc_assign a JOIN services v ON v.id=a.service_id JOIN tasks t ON t.id=a.task_id LEFT JOIN checks c ON c.service_id=a.service_id AND c.task_id=a.task_id WHERE v.site=? AND v.id<>? AND v.day>=? AND $like ORDER BY v.day DESC, (CASE v.svc WHEN 'soir' THEN 2 ELSE 1 END) DESC, v.id DESC", [$site0, $svid, $from]);
}
function dish_last(int $svid, string $site0): int { // qui a fait la plonge au service précédent (la vraie plonge, pas la serpillière) ; 0 si inconnu
  try { foreach (dish_hist($svid, $site0) as $r) if (stripos((string)$r['title'], 'plonge') !== false) return (int)$r['uid']; } catch (Throwable $e) {}
  return 0;
}
function dish_pick(array $people, int $svid, string $site0, int $hold = 0): int {
  try {
    $cnt = array_fill_keys($people, 0); $last = array_fill_keys($people, ''); $prev = dish_last($svid, $site0);
    foreach (dish_hist($svid, $site0) as $r) {
      $u = (int)$r['uid']; $k = $r['day'] . ($r['svc'] === 'soir' ? '2' : '1');
      if (!isset($cnt[$u])) continue;
      $cnt[$u]++; if ($last[$u] === '' || $k > $last[$u]) $last[$u] = $k;
    }
    $cand = count($people) >= 2 ? array_values(array_diff($people, [$prev])) : $people; if (!$cand) $cand = $people;
    try { // jamais la plonge deux fois de suite POUR LUI : si au dernier service où il était là il avait déjà la plonge, il passe son tour (même si d'autres équipes sont passées entre-temps, ex. midi puis soir)
      $dh = dish_hist($svid, $site0); $dishBy = []; foreach ($dh as $r) if (stripos((string)$r['title'], 'plonge') !== false) $dishBy[(int)$r['vid']] = (int)$r['uid'];
      $skip = [];
      foreach ($cand as $u) {
        $lv = row("SELECT v.id FROM svc_assign a JOIN services v ON v.id=a.service_id WHERE a.user_id=? AND v.site=? AND v.id<>? AND v.day>=? ORDER BY v.day DESC, (CASE v.svc WHEN 'soir' THEN 2 ELSE 1 END) DESC, v.id DESC LIMIT 1", [$u, $site0, $svid, date('Y-m-d', strtotime(today() . ' 12:00:00 -21 days'))]);
        if ($lv && ($dishBy[(int)$lv['id']] ?? 0) === (int)$u) $skip[] = $u;
      }
      $rest = array_values(array_diff($cand, $skip)); if ($rest) $cand = $rest;
    } catch (Throwable $e) {}
    $rnd = []; foreach ($cand as $c) $rnd[$c] = $c === $hold ? 0 : mt_rand(1, mt_getrandmax()); // à égalité parfaite, celui qui l'a déjà la garde (pas de ping-pong)
    usort($cand, fn($x, $y) => [$last[$x], $cnt[$x], $rnd[$x]] <=> [$last[$y], $cnt[$y], $rnd[$y]]); // le plus ancien d'abord (jamais fait = en premier), puis le moins chargé, puis au hasard
    if (!$hold || (int)$cand[0] !== $hold) try { $lg = (array)json_decode(setting('dish_log', '[]'), true); $lg[] = [date('Y-m-d H:i:s'), $site0, $svid, $people, $prev, (int)$cand[0], $last, $cnt]; set_setting('dish_log', json_encode(array_slice($lg, -25))); } catch (Throwable $e) {} // trace des choix (diagnostic, route admin dish_log)
    return (int)$cand[0];
  } catch (Throwable $e) { return (int)$people[array_rand($people)]; }
}
function assign_sync(int $svid, array $tasks, array $checks, array $extra = []): array {
  ensure_assign();
  $present = svc_present_ids($svid);
  $ex = []; foreach (rows('SELECT task_id,user_id FROM svc_assign WHERE service_id=?', [$svid]) as $r) $ex[(int)$r['task_id']] = (int)$r['user_id'];
  $pin = []; foreach (rows('SELECT task_id FROM svc_assign WHERE service_id=? AND pinned=1', [$svid]) as $r) $pin[(int)$r['task_id']] = 1;
  $elig = array_values(array_unique(array_merge($present, array_map('intval', $extra))));
  if (!$elig) return $ex;
  // tâche réservée à quelqu'un (ex. la plonge de Kilian) : si elle avait été donnée à un autre pendant que le réservé n'était pas encore là, on la retire à cet autre dès que le réservé est présent
  try {
    foreach (rows("SELECT id,only_users,open_absent FROM tasks WHERE only_users IS NOT NULL AND only_users<>''") as $rt) {
      $rid = (int)$rt['id']; if (!isset($ex[$rid])) continue;
      $allowed = array_map('intval', array_filter(explode(',', (string)$rt['only_users']), 'strlen'));
      if (!$allowed || in_array($ex[$rid], $allowed, true)) continue;
      if (!empty($rt['open_absent']) && !array_intersect($allowed, $present)) continue; // personne de réservé : la tâche est ouverte à tous, on garde
      q('DELETE FROM svc_assign WHERE service_id=? AND task_id=?', [$svid, $rid]); unset($ex[$rid]);
    }
  } catch (Throwable $e) {}
  $put = function (int $tid, int $uid) use ($svid, &$ex) {
    try { q('DELETE FROM svc_assign WHERE service_id=? AND task_id=?', [$svid, $tid]); q('INSERT INTO svc_assign(service_id,task_id,user_id) VALUES(?,?,?)', [$svid, $tid, $uid]); } catch (Throwable $e) {}
    $ex[$tid] = $uid;
  };
  $drop = function (int $tid) use ($svid, &$ex) { if (isset($ex[$tid])) { unset($ex[$tid]); q('DELETE FROM svc_assign WHERE service_id=? AND task_id=?', [$svid, $tid]); } };
  $site0 = (string)(row('SELECT site FROM services WHERE id=?', [$svid])['site'] ?? '');
  // 400 : une seule personne fait plonge + serpillière. LDB : la plonge est seule, la serpillère est distribuée comme les autres tâches
  $isDish = fn($t) => (bool)preg_match($site0 === 'ldb' ? '~plonge~iu' : '~plonge|serpilli~iu', (string)$t['title']);
  // cœur de la répartition dans un groupe de personnes ; $dishRule : une seule personne fait plonge + serpillière et rien d'autre
  $run = function (array $ts, array $people, bool $dishRule) use (&$ex, $checks, $put, $drop, $isDish, $svid, $site0, $pin) {
    if (!$people || !$ts) return;
    $pp = null;
    if ($dishRule && count($people) >= 2 && array_filter($ts, $isDish)) { // seulement s'il reste une tâche de plonge à répartir (sinon personne n'est mis de côté pour rien)
      $hold = 0; $started = false;
      foreach ($ts as $t) if ($isDish($t)) { if (isset($checks[(int)$t['id']])) $started = true; if (!$hold && isset($ex[(int)$t['id']]) && in_array($ex[(int)$t['id']], $people, true)) $hold = (int)$ex[(int)$t['id']]; }
      if ($hold && $started) $pp = $hold; // déjà commencée (une des tâches est cochée) : elle reste à celui qui l'a
      // sinon, la plonge va TOUJOURS à celui qui ne l'a pas faite depuis le plus longtemps : si quelqu'un de plus ancien arrive, elle change de mains (à égalité, elle reste à celui qui l'a)
      if ($pp === null) $pp = dish_pick($people, $svid, $site0, $hold); // tour de rôle équitable (et plus jamais deux fois d'affilée)
      if ($hold && !$started && $pp !== $hold) { // la plonge change de mains : on prévient les deux, en rigolant (une seule fois par service et par personne)
        foreach ([[(int)$hold, 'Plonge : tu es libéré 🎉', 'Ton collègue ne l\'a pas faite depuis plus longtemps que toi : c\'est son tour, pas le tien 😄'], [(int)$pp, 'Plonge + serpillière pour toi 🧽', 'Ton collègue l\'a faite plus récemment que toi : toi, ça fait plus longtemps ! C\'est ton tour 😄']] as [$u, $ti, $bo]) {
          $k = 'dishnote_' . $svid . '_' . $u; if (setting($k)) continue; set_setting($k, '1');
          try { push_user($u, $ti, $bo, '/'); } catch (Throwable $e) {}
        }
      }
    }
    $pool = $pp === null ? $people : array_values(array_diff($people, [$pp]));
    $normal = []; $dish = [];
    foreach ($ts as $t) { if ($pp !== null && $isDish($t)) $dish[] = $t; else $normal[] = $t; }
    foreach ($dish as $t) { $tid = (int)$t['id']; if (!isset($checks[$tid]) && ($ex[$tid] ?? 0) !== $pp) $put($tid, $pp); }
    $load = array_fill_keys($pool, 0); $pending = []; $un = [];
    foreach ($normal as $t) {
      $tid = (int)$t['id']; $done = isset($checks[$tid]);
      if (isset($ex[$tid]) && in_array($ex[$tid], $pool, true)) { $load[$ex[$tid]]++; if (!$done && !isset($pin[$tid])) $pending[$ex[$tid]][] = $tid; } // tâche passée à la main : comptée, mais jamais déplacée
      elseif (!$done) $un[] = $tid;
      else $drop($tid);
    }
    $minu = function () use (&$load) { $m = min($load); $c = array_keys(array_filter($load, fn($v) => $v === $m)); return $c[array_rand($c)]; };
    shuffle($un);
    // toutes les pizzerias : à nombre égal, la tâche va à celui qui ne l'a pas eue depuis le plus longtemps (jamais eue = en premier) ; au hasard s'il y a égalité
    $rot = function (int $tid) use (&$load, $svid) {
      $m = min($load); $c = array_keys(array_filter($load, fn($v) => $v === $m)); if (count($c) < 2) return $c[0];
      $last = []; try { foreach (rows('SELECT a.user_id, MAX(s.day) d FROM svc_assign a JOIN services s ON s.id=a.service_id WHERE a.task_id=? AND a.service_id<>? AND s.day>=? GROUP BY a.user_id', [$tid, $svid, date('Y-m-d', strtotime('-90 days'))]) as $r) $last[(int)$r['user_id']] = (string)$r['d']; } catch (Throwable $e) {}
      shuffle($c); usort($c, fn($a, $b) => strcmp($last[$a] ?? '0000-00-00', $last[$b] ?? '0000-00-00')); // le plus ancien d'abord (le tri garde l'ordre aléatoire des égalités)
      return $c[0];
    };
    foreach ($un as $tid) { $u = $rot((int)$tid); $put($tid, $u); $load[$u]++; $pending[$u][] = $tid; }
    for ($i = 0; $i < 60; $i++) {
      $mx = array_keys($load, max($load))[0]; $mn = $minu();
      if ($load[$mx] - $load[$mn] < 2 || empty($pending[$mx])) break;
      $k = array_rand($pending[$mx]); $tid = $pending[$mx][$k]; array_splice($pending[$mx], $k, 1);
      $put($tid, $mn); $load[$mx]--; $load[$mn]++; $pending[$mn][] = $tid;
    }
  };
  $free = array_values(array_filter($tasks, fn($t) => empty($t['only_users'])));
  // personnes « tâches fixes seulement » (ex. Kilian à LDB) : pas de tâches ordinaires, mais elles gardent les grandes corvées (🔁) quand c'est leur tour
  try { $fx = in_array(date('N'), ['5', '6'], true) ? [] : array_map('intval', array_column(rows('SELECT id FROM users WHERE fixed_only=1'), 'id')); } catch (Throwable $e) { $fx = []; } // le vendredi et le samedi, ceux « tâches fixes seulement » (Kilian) reçoivent le reste au hasard comme tout le monde ; leur tâche réservée (la plonge) reste pour eux
  $fxHere = array_values(array_intersect($elig, $fx));
  if ($fxHere && array_diff($elig, $fxHere)) {
    $ord = array_values(array_filter($free, fn($t) => (int)$t['id'] < CHORE_BASE)); $chr = array_values(array_filter($free, fn($t) => (int)$t['id'] >= CHORE_BASE));
    $others = array_values(array_diff($elig, $fxHere));
    foreach ($ord as $t0) { $tid0 = (int)$t0['id']; if (isset($ex[$tid0]) && in_array($ex[$tid0], $fxHere, true) && !isset($checks[$tid0])) $drop($tid0); } // ce qui lui avait été donné repart vers les autres
    $run($ord, $others, true); $run($chr, $elig, false);
    return $ex;
  }
  // groupe « températures » (Sanah, Chloé, Fabiola…) : seulement les tâches marquées « groupe », les autres n'ont pas ces tâches
  $in = implode(',', array_map('intval', $elig));
  $grp = array_map('intval', array_column(rows("SELECT id FROM users WHERE temp_access=1 AND id IN ($in)"), 'id'));
  $oth = array_values(array_diff($elig, $grp));
  $sx = row('SELECT site,svc FROM services WHERE id=?', [$svid]); $everyone = $sx && $sx['site'] === 'ldb' && $sx['svc'] === 'midi'; // LDB midi : Sanah, Chloé et Fabiola partagent aussi le nettoyage
  if ($grp && $oth && !$everyone) {
    $run(array_values(array_filter($free, fn($t) => (int)($t['group_only'] ?? 0) === 1)), $grp, false);
    $run(array_values(array_filter($free, fn($t) => (int)($t['group_only'] ?? 0) === 2)), $elig, false); // 2 = tâche pour tout le monde
    $run(array_values(array_filter($free, fn($t) => !in_array((int)($t['group_only'] ?? 0), [1, 2], true))), $oth, true);
  } else {
    $run($free, $elig, true);
  }
  return $ex;
}
function ensure_finish(): void {
  static $done = false; if ($done) return; $done = true;
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  db()->exec("CREATE TABLE IF NOT EXISTS service_done(id $ai, service_id INT, user_id INT, user_name VARCHAR(100), done_at VARCHAR(19))$tail");
}
// Clôture automatique : toutes les tâches cochées + relevés de températures faits + au moins une personne a validé sa part
// ----- chrono et record de rapidité (du 1er pointage à la clôture) -----
function svc_first(int $svid): ?string { // départ du chrono : 13h15 le midi, 21h15 le soir (réglable : chrono_midi, chrono_soir)
  $s = row('SELECT day,svc FROM services WHERE id=?', [$svid]); if (!$s) return null;
  $hm = (string)setting($s['svc'] === 'midi' ? 'chrono_midi' : 'chrono_soir', $s['svc'] === 'midi' ? '13:15' : '21:15');
  return $s['day'] . ' ' . $hm . ':00';
}
function svc_record(string $site, string $svc, int $excl = 0): ?array { // meilleur temps : [secondes, jour] (au moins 8 min : en dessous, ce n'est pas crédible)
  $best = null;
  foreach (rows('SELECT s.id,s.day,s.closed_at FROM services s WHERE s.site=? AND s.svc=? AND s.closed_at IS NOT NULL AND s.id<>?', [$site, $svc, $excl]) as $r) {
    $r['f'] = svc_first((int)$r['id']); if (!$r['f']) continue; $d = strtotime((string)$r['closed_at']) - strtotime((string)$r['f']);
    if ($d >= 480 && $d <= 6 * 3600 && ($best === null || $d < $best[0])) $best = [$d, $r['day']];
  }
  return $best;
}
function svc_chrono(string $site, string $svc, array $sv): array {
  $f = svc_first((int)$sv['id']); $rec = svc_record($site, $svc, (int)$sv['id']);
  $dur = ($f && !empty($sv['closed_at'])) ? strtotime((string)$sv['closed_at']) - strtotime($f) : null;
  return ['now' => time(), 'at' => $f ? substr($f, 11, 5) : null, 'start' => $f ? strtotime($f) : null, 'best' => $rec ? $rec[0] : null, 'dur' => $dur];
}
function svc_record_check(string $site, string $svc, array $sv): void { // appelée juste après la clôture : record battu ? l'équipe et les gérants sont félicités
  global $SITES; $f = svc_first((int)$sv['id']); if (!$f) return;
  $d = time() - strtotime($f); $prev = svc_record($site, $svc, (int)$sv['id']);
  if ($d < 480 || $d > 6 * 3600 || !$prev || $d >= $prev[0]) return;
  $fm = fn($s) => floor($s / 60) . ' min ' . str_pad((string)($s % 60), 2, '0', STR_PAD_LEFT) . ' s';
  $GLOBALS['svc_rec'] = ['secs' => $d, 'prev' => $prev[0]];
  $t = '🏆 Record battu à ' . ($SITES[$site]['name'] ?? $site) . ' !'; $b = 'Service du ' . $svc . ' bouclé en ' . $fm($d) . ' (ancien record : ' . $fm($prev[0]) . '). Bravo à l\'équipe !';
  push_roles(['staff'], $t, $b, '/', 'latest_push_staff'); push_roles(['manager'], $t, $b, '/admin.html', 'latest_push_mgr'); push_roles(['admin'], $t, $b, '/admin.html', 'latest_push');
}
function try_close(string $site, string $svc, array $sv): bool {
  global $SITES;
  if (!empty($sv['closed_at'])) return false;
  ensure_finish();
  if (!row('SELECT id FROM service_done WHERE service_id=?', [$sv['id']])) return false;
  $tasks = tasks_for($site, $svc);
  $done = rows('SELECT user_name,task_id FROM checks WHERE service_id=?', [$sv['id']]);
  $ids = array_column($done, 'task_id');
  try { $pres = array_map('intval', array_column(rows('SELECT user_id FROM svc_presence WHERE service_id=?', [$sv['id']]), 'user_id')); } catch (Throwable $e) { $pres = []; }
  foreach ($tasks as $t) {
    if (in_array($t['id'], $ids)) continue;
    // tâche réservée à certaines personnes (ex. étiquettes DLC) : elle ne bloque pas la clôture si aucune d'elles n'est encore en train de travailler (absentes, ou ont déjà validé leur part)
    if ((int)($t['none_ok'] ?? 0) === 1 && !empty($t['only_users'])) {
      try { $fin = array_map('intval', array_column(rows('SELECT user_id FROM service_done WHERE service_id=?', [$sv['id']]), 'user_id')); } catch (Throwable $e) { $fin = []; }
      if (!array_diff(array_intersect(array_map('intval', explode(',', $t['only_users'])), $pres), $fin)) continue;
    }
    return false;
  }
  if (missing_temps($site, $svc)) return false;
  try { if (row("SELECT id FROM checks WHERE service_id=? AND rv='pending' LIMIT 1", [$sv['id']])) return false; } catch (Throwable $e) {} // photo signalée par l'IA : le responsable doit d'abord la valider
  $names = array_values(array_unique(array_column($done, 'user_name')));
  q('UPDATE services SET closed_at=?, closed_by=? WHERE id=? AND closed_at IS NULL', [now(), implode(', ', $names), $sv['id']]);
  push_closure('✅ ' . $SITES[$site]['name'] . ' · ' . $svc . ' clôturé', count($tasks) . ' tâches faites · ' . date('H:i'), '/admin.html#rapport-' . $sv['id']);
  try { svc_record_check($site, $svc, $sv); } catch (Throwable $e) {}
  return true;
}
function ensure_task_cols(): void {
  static $d = false; if ($d) return; $d = true;
  if (!setting('tasks_group_col')) { try { db()->exec('ALTER TABLE tasks ADD COLUMN group_only TINYINT DEFAULT 0'); } catch (Throwable $e) {} set_setting('tasks_group_col', '1'); }
  if (!setting('tasks_none_col')) { try { db()->exec('ALTER TABLE tasks ADD COLUMN none_ok TINYINT DEFAULT 0'); } catch (Throwable $e) {} set_setting('tasks_none_col', '1'); }
  if (!setting('tasks_open_col')) { try { db()->exec('ALTER TABLE tasks ADD COLUMN open_absent TINYINT DEFAULT 0'); } catch (Throwable $e) {} set_setting('tasks_open_col', '1'); }
  if (!setting('tasks_days_col')) { try { db()->exec('ALTER TABLE tasks ADD COLUMN days_off VARCHAR(20) NULL'); } catch (Throwable $e) {} set_setting('tasks_days_col', '1'); } // jours de la semaine (1=lundi … 7=dimanche) où la tâche n'apparaît PAS
  if (!setting('tasks_only_col')) { try { db()->exec('ALTER TABLE tasks ADD COLUMN only_users VARCHAR(100) NULL'); } catch (Throwable $e) {} set_setting('tasks_only_col', '1'); }
  if (!setting('seed_400_stock_1') && setting('tasks_group_col') && setting('tasks_days_col')) { // 400, soir, pour le groupe : le stock en haut, tous les 2 jours (lundi, mercredi, vendredi)
    try {
      if (!row("SELECT id FROM tasks WHERE site='400' AND service='soir' AND title='Le stock en haut' AND active=1")) {
        $pos = (int)(row("SELECT MAX(pos) m FROM tasks WHERE site='400' AND service='soir'")['m'] ?? 0) + 1;
        q("INSERT INTO tasks(site,service,title,info,photo_req,pos,active,group_only,days_off) VALUES('400','soir',?,?,1,?,1,1,'2,4,6,7')", ['Le stock en haut', 'À faire tous les 2 jours : lundi, mercredi et vendredi.', $pos]);
      }
      set_setting('seed_400_stock_1', '1');
    } catch (Throwable $e) {}
  }
  if (!setting('seed_400_saladette_1')) { // 400, chaque soir : nettoyer la saladette, 2 photos (intérieur / extérieur)
    set_setting('seed_400_saladette_1', '1');
    try {
      if (!row("SELECT id FROM tasks WHERE site='400' AND service='soir' AND title='Nettoyer la saladette' AND active=1")) {
        $pos = (int)(row("SELECT MAX(pos) m FROM tasks WHERE site='400' AND service='soir'")['m'] ?? 0) + 1;
        q("INSERT INTO tasks(site,service,title,info,photo_req,pos,active) VALUES('400','soir',?,?,2,?,1)", ['Nettoyer la saladette', "2 photos à prendre :\n1) Photo 1 : l'intérieur de la saladette.\n2) Photo 2 : l'extérieur de la saladette.", $pos]);
      }
    } catch (Throwable $e) {}
  }
  if (!setting('seed_400_bainmarie_fix_1')) { // le nettoyage du bain-marie existait déjà au 400 : on le passe à 2 photos (face / côté) et on masque (sans rien effacer) le doublon créé par erreur
    set_setting('seed_400_bainmarie_fix_1', '1');
    try {
      $ex = row("SELECT * FROM tasks WHERE site='400' AND active=1 AND (LOWER(title) LIKE '%bain%marie%') AND title<>'Nettoyer le bain-marie' ORDER BY id LIMIT 1");
      if ($ex) {
        $add = "2 photos à prendre :\n1) Photo 1 : le bain-marie de face.\n2) Photo 2 : le bain-marie de côté.";
        $inf = trim((string)($ex['info'] ?? '')); if (stripos($inf, 'Photo 1') === false) $inf = ($inf === '' ? '' : $inf . "\n\n") . $add;
        q('UPDATE tasks SET photo_req=2, info=? WHERE id=?', [$inf, $ex['id']]);
      }
      set_setting('seed_400_bainmarie_1', '1'); // plus jamais recréée
      q("UPDATE tasks SET active=0 WHERE site='400' AND title='Nettoyer le bain-marie'" . ($ex ? ' AND id<>' . (int)$ex['id'] : '')); // masquée, rien n'est effacé
    } catch (Throwable $e) {}
  }
  if (!setting('seed_400_bainmarie_fix_2')) { // « Nettoyage du bain-marie » (400) : 2 photos, face / côté — refait au cas où le premier passage ne l'aurait pas trouvé
    set_setting('seed_400_bainmarie_fix_2', '1');
    try {
      foreach (rows("SELECT * FROM tasks WHERE site='400' AND active=1 AND LOWER(title) LIKE '%bain%marie%' AND title<>'Nettoyer le bain-marie'") as $ex) {
        $inf = trim((string)($ex['info'] ?? '')); if (stripos($inf, 'Photo 1') === false) $inf = ($inf === '' ? '' : $inf . "\n\n") . "2 photos à prendre :\n1) Photo 1 : le bain-marie de face.\n2) Photo 2 : le bain-marie de côté.";
        q('UPDATE tasks SET photo_req=2, info=? WHERE id=?', [$inf, $ex['id']]);
      }
    } catch (Throwable $e) {}
  }
  if (!setting('seed_400_bainmarie_1')) { // 400, chaque soir : nettoyer le bain-marie, 2 photos (face / côté)
    set_setting('seed_400_bainmarie_1', '1');
    try {
      if (!row("SELECT id FROM tasks WHERE site='400' AND service='soir' AND title='Nettoyer le bain-marie' AND active=1")) {
        $pos = (int)(row("SELECT MAX(pos) m FROM tasks WHERE site='400' AND service='soir'")['m'] ?? 0) + 1;
        q("INSERT INTO tasks(site,service,title,info,photo_req,pos,active) VALUES('400','soir',?,?,2,?,1)", ['Nettoyer le bain-marie', "2 photos à prendre :\n1) Photo 1 : le bain-marie de face.\n2) Photo 2 : le bain-marie de côté.", $pos]);
      }
    } catch (Throwable $e) {}
  }
  if (!setting('seed_ldb_toilettes_1')) { // LDB, chaque soir : l'espace des toilettes, donné au hasard à n'importe qui présent ; photo obligatoire
    try {
      if (!row("SELECT id FROM tasks WHERE site='ldb' AND service='soir' AND title='Nettoyer l''espace des toilettes' AND active=1")) {
        $pos = (int)(row("SELECT MAX(pos) m FROM tasks WHERE site='ldb' AND service='soir'")['m'] ?? 0) + 1;
        q("INSERT INTO tasks(site,service,title,info,photo_req,pos,active) VALUES('ldb','soir',?,?,1,?,1)", ["Nettoyer l'espace des toilettes", "Photo de l'espace des toilettes une fois nettoyé.", $pos]);
      }
      set_setting('seed_ldb_toilettes_1', '1');
    } catch (Throwable $e) {}
  }
  if (!setting('seed_ldb_escalier_1')) { // LDB, chaque soir : l'escalier et la rambarde, pour le groupe des filles (Fabiola, Chloé, Sanah) ; photo obligatoire
    try {
      if (!row("SELECT id FROM tasks WHERE site='ldb' AND service='soir' AND title='Escalier et rambarde' AND active=1")) {
        $pos = (int)(row("SELECT MAX(pos) m FROM tasks WHERE site='ldb' AND service='soir'")['m'] ?? 0) + 1;
        q("INSERT INTO tasks(site,service,title,info,photo_req,pos,active,group_only) VALUES('ldb','soir','Escalier et rambarde',?,1,?,1,1)", ["Nettoyer l'escalier et la rambarde.", $pos]);
      }
      set_setting('seed_ldb_escalier_1', '1');
    } catch (Throwable $e) {}
  }
}
function tasks_open_fix(array $r, string $site, string $svc): array {
  // tâche réservée à quelqu'un mais « ouverte si absent » : si aucune des personnes réservées n'est connectée à ce service, tout le monde peut la faire
  $oa = array_values(array_filter($r, fn($t) => !empty($t['open_absent']) && !empty($t['only_users'])));
  if ($oa) {
    $sv0 = row('SELECT id FROM services WHERE site=? AND svc=? AND day=?', [$site, $svc, today()]); $pres0 = [];
    if ($sv0) { try { $pres0 = array_map('intval', array_column(rows('SELECT user_id FROM svc_presence WHERE service_id=?', [$sv0['id']]), 'user_id')); } catch (Throwable $e) {} }
    foreach ($r as $i => $t) { if (empty($t['open_absent']) || empty($t['only_users'])) continue; if (!array_intersect(array_map('intval', explode(',', $t['only_users'])), $pres0)) { $r[$i]['only_users'] = null; $r[$i]['open_now'] = 1; } }
  }
  return $r;
}
function tasks_for(string $site, string $svc): array {
  ensure_task_cols();
  $r = rows("SELECT * FROM tasks WHERE site=? AND active=1 AND (service=? OR service='both') ORDER BY pos,id", [$site, $svc]);
  $dn = (string)date('N'); $r = array_values(array_filter($r, fn($t) => empty($t['days_off']) || !array_intersect([$dn, $dn . ':' . $svc], explode(',', (string)$t['days_off'])))); // « 5 » = le vendredi entier, « 5:soir » = le vendredi soir seulement
  ensure_chores();
  $r = tasks_open_fix($r, $site, $svc);
  foreach (rows("SELECT * FROM chores WHERE site=? AND active=1 AND (service=? OR service='both') AND (next_day=? OR last_done=? OR (grp IS NOT NULL AND next_day IS NOT NULL AND next_day<=?))", [$site, $svc, today(), today(), today()]) as $c) {
    if ($c['service'] === 'both' && $c['next_day'] !== today()) { // corvée midi ou soir, déjà faite aujourd'hui : elle n'apparaît que dans le service où elle a été cochée
      $sv0 = service_row($site, $svc, false);
      if (!$sv0 || !row('SELECT id FROM checks WHERE service_id=? AND task_id=?', [$sv0['id'], CHORE_BASE + (int)$c['id']])) continue;
    }
    $r[] = chore_task($c);
  }
  return $r;
}
const CHORE_BASE = 100000;
function chore_task(array $c): array {
  $t = ['id' => CHORE_BASE + (int)$c['id'], 'site' => $c['site'], 'service' => $c['service'], 'title' => '🔁 ' . $c['title'], 'info' => $c['info'], 'photo_req' => (int)$c['photo_req'], 'pos' => 999, 'active' => 1, 'chore_id' => (int)$c['id'], 'group_only' => (int)($c['grp_only'] ?? 0)];
  try { $t['postp'] = chore_postpone_info($c); } catch (Throwable $e) { $t['postp'] = null; }
  if (($c['service'] ?? '') === 'both') $t['none_ok'] = 1; // midi OU soir, au choix de l'équipe : ne bloque pas la clôture
  if (!empty($c['user_id'])) { $t['only_users'] = (string)(int)$c['user_id']; $t['none_ok'] = 1; } // toujours la même personne, quel que soit le jour tiré ; ne bloque pas la clôture si elle est absente
  if (!empty($c['grp']) && $c['next_day'] && $c['next_day'] <= today()) { $crew = chore_grp_crew((string)$c['grp'], (string)$c['site']); if ($crew) $t['only_users'] = implode(',', $crew); } // grand nettoyage à plusieurs jours : toujours les mêmes personnes
  return $t;
}
// ----- report d'une corvée (bouton « Reporter » côté employé) : au prochain jour d'ouverture, 4 jours maximum après le jour d'origine -----
function chore_open_day(string $svc, string $from): ?string { // prochain jour où ce service (midi / soir) existe, après $from
  $h = hours();
  for ($i = 1; $i <= 7; $i++) {
    $ts = strtotime($from . ' 12:00:00 +' . $i . ' day'); $w = (string)date('w', $ts);
    foreach ((array)($h[$w] ?? []) as $win) { if (!is_array($win) || !isset($win[0])) continue; if (($svc === 'soir') === ((int)$win[0] >= 16)) return date('Y-m-d', $ts); }
  }
  return null;
}
function chore_postpone_info(array $c): ?array { // null = pas de bouton (déjà faite, grand nettoyage à plusieurs jours, ou plus aucun service possible dans la limite de 4 jours)
  if (!empty($c['grp']) || empty($c['next_day']) || $c['next_day'] !== today() || ($c['last_done'] ?? null) === today()) return null;
  $base = !empty($c['orig_day']) ? (string)$c['orig_day'] : (string)$c['next_day'];
  $h = hours(); $now = current_svc(); $tom = date('Y-m-d', strtotime(today() . ' 12:00:00 +1 day')); $opts = [];
  for ($i = 0; $i <= 8 && count($opts) < 8; $i++) {
    $ts = strtotime(today() . ' 12:00:00 +' . $i . ' day'); $day = date('Y-m-d', $ts); $w = (string)date('w', $ts);
    $diff = (int)round(($ts - strtotime($base . ' 12:00:00')) / 86400); if ($diff > 4) break;
    $has = ['midi' => false, 'soir' => false];
    foreach ((array)($h[$w] ?? []) as $win) { if (!is_array($win) || !isset($win[0])) continue; $has[(int)$win[0] >= 16 ? 'soir' : 'midi'] = true; }
    foreach (['midi', 'soir'] as $sv) {
      if (!$has[$sv]) continue;
      if ($i === 0 && !($now === 'midi' && $sv === 'soir')) continue; // aujourd'hui : seulement le service du soir, si on est au midi
      $dn = $i === 0 ? 'ce soir' : ($day === $tom ? 'demain' : DAYS_FR[(int)date('w', $ts)] . ' ' . date('d/m', $ts));
      $opts[] = ['day' => $day, 'svc' => $sv, 'label' => $i === 0 ? 'Ce soir' : ucfirst($dn) . ' ' . $sv, 'left' => 4 - $diff];
    }
  }
  if (!$opts) return null;
  return ['to' => $opts[0]['day'], 'label' => lcfirst($opts[0]['label']), 'left' => $opts[0]['left'], 'options' => $opts];
}
// ----- grand nettoyage sur plusieurs jours (ex. étage labo : 2 jours de suite, tous les 15 jours, 2 personnes) -----
function chore_grp_state(string $g): array {
  $k = 'chg_' . $g; $s = json_decode((string)setting($k, ''), true); if (!is_array($s)) $s = [];
  if (!empty($s['next']) && today() >= $s['next']) { $s = ['start' => $s['next'], 'next' => null, 'crew' => null]; set_setting($k, json_encode($s)); } // la série suivante commence
  return $s;
}
function chore_grp_save(string $g, array $s): void { set_setting('chg_' . $g, json_encode($s)); }
// jour 1 de la série : lundi à mercredi (le jour 2 reste en semaine), entre $from et $to jours d'aujourd'hui
function chore_grp_pick(int $from, int $to): string {
  $c = [];
  for ($i = $from; $i <= $to; $i++) { $t = strtotime(today() . " 12:00:00 +$i day"); if ((int)date('N', $t) <= 3) $c[] = date('Y-m-d', $t); }
  if (!$c) return chore_grp_pick($from + 7, $to + 7);
  return $c[array_rand($c)];
}
function chore_grp_crew(string $g, string $site): array {
  $s = chore_grp_state($g); if (!empty($s['crew'])) return array_map('intval', $s['crew']);
  ensure_planning();
  $cand = array_map('intval', array_column(rows("SELECT DISTINCT s.user_id FROM shifts s JOIN users u ON u.id=s.user_id WHERE s.site=? AND s.day=? AND s.t_from>='16:00' AND u.active=1 AND u.role='staff' AND COALESCE(u.temp_access,0)=0 AND COALESCE(s.note,'')<>'École'", [$site, (string)date('N')]), 'user_id'));
  if (count($cand) >= 2) { shuffle($cand); $crew = array_slice($cand, 0, 2); }
  elseif ($cand) $crew = $cand;
  else $crew = array_map('intval', array_column(rows("SELECT id FROM users WHERE active=1 AND role='staff' AND COALESCE(temp_access,0)=0"), 'id')); // personne de planifié : tout le monde sauf Sanah, Chloé, Fabiola
  $s['crew'] = $crew; chore_grp_save($g, $s);
  return $crew;
}
// ---------- registre des allergènes (les 14 allergènes à déclaration obligatoire) ----------
function allergen_list(): array {
  return ['gluten' => ['Gluten', '🌾'], 'crustaces' => ['Crustacés', '🦐'], 'oeufs' => ['Œufs', '🥚'], 'poisson' => ['Poisson', '🐟'], 'arachides' => ['Arachides', '🥜'],
    'soja' => ['Soja', '🫘'], 'lait' => ['Lait', '🥛'], 'coque' => ['Fruits à coque', '🌰'], 'celeri' => ['Céleri', '🥬'], 'moutarde' => ['Moutarde', '🟡'],
    'sesame' => ['Sésame', '⚪'], 'sulfites' => ['Sulfites', '🍷'], 'lupin' => ['Lupin', '🌼'], 'mollusques' => ['Mollusques', '🐚']];
}
function ensure_allergens(): void {
  static $d = false; if ($d) return; $d = true;
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  db()->exec("CREATE TABLE IF NOT EXISTS dishes(id $ai, name VARCHAR(120), cat VARCHAR(60) NULL, allergens VARCHAR(200) NULL, note VARCHAR(200) NULL, active TINYINT DEFAULT 1, updated_at VARCHAR(19) NULL)$tail");
}
function ensure_chores(): void {
  static $d = false; if ($d) return; $d = true;
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  db()->exec("CREATE TABLE IF NOT EXISTS chores(id $ai, site VARCHAR(10), title VARCHAR(200), info TEXT NULL, service VARCHAR(10) DEFAULT 'soir', photo_req TINYINT DEFAULT 0, every_days INT DEFAULT 14, next_day VARCHAR(10) NULL, last_done VARCHAR(10) NULL, notified_day VARCHAR(10) NULL, active TINYINT DEFAULT 1)$tail");
  if (!setting('chores_user_col')) { try { db()->exec('ALTER TABLE chores ADD COLUMN user_id INT NULL'); } catch (Throwable $e) {} set_setting('chores_user_col', '1'); }
  if (!setting('chores_orig_col')) { try { db()->exec('ALTER TABLE chores ADD COLUMN orig_day VARCHAR(10) NULL'); } catch (Throwable $e) {} set_setting('chores_orig_col', '1'); } // jour d'origine d'une corvée reportée (pour limiter le report à 4 jours)
  if (!setting('chores_svc_col')) { try { db()->exec('ALTER TABLE chores ADD COLUMN svc_orig VARCHAR(10) NULL'); } catch (Throwable $e) {} set_setting('chores_svc_col', '1'); } // service d'origine d'une corvée reportée vers un autre service (midi/soir)
  if (setting('chores_svc_col')) { try { db()->exec("UPDATE chores SET service=svc_orig, svc_orig=NULL WHERE svc_orig IS NOT NULL AND orig_day IS NULL AND (last_done IS NULL OR last_done<'" . today() . "')"); } catch (Throwable $e) {} } // une fois faite (ou remise à zéro), la corvée retrouve son service habituel
  if (!setting('chores_grp_col')) { foreach (['ALTER TABLE chores ADD COLUMN grp VARCHAR(30) NULL', 'ALTER TABLE chores ADD COLUMN day_off TINYINT DEFAULT 0'] as $q0) { try { db()->exec($q0); } catch (Throwable $e) {} } set_setting('chores_grp_col', '1'); }
  if (!setting('seed_ldb_aspi_1')) { // LDB : « Nettoyer l'aspirateur » une fois par semaine, un jour au hasard, à tour de rôle ; photo obligatoire
    set_setting('seed_ldb_aspi_1', '1');
    try {
      if (!row("SELECT id FROM chores WHERE site='ldb' AND title=? AND active=1", ['Nettoyer l\'aspirateur']))
        q("INSERT INTO chores(site,title,info,service,photo_req,every_days,next_day,active) VALUES('ldb',?,'','soir',1,7,?,1)", ['Nettoyer l\'aspirateur', chore_period_pick('week', 'ldb', 0, true)]);
    } catch (Throwable $e) {}
  }
  if (!setting('seed_ldb_hebdo_1')) { // corvées de la semaine à LDB (une fois par semaine, photo obligatoire, au service du soir)
    set_setting('seed_ldb_hebdo_1', '1');
    foreach (['Plinthes', 'Nacos', 'Vitre de la porte', 'Panneau de la plonge', 'Dessous des frigos', 'Dessus des frigos', 'Étagère des boissons : tout enlever, nettoyer, remettre', 'Murs des toilettes', 'Porte arrière côté poubelles', 'Étagère des boîtes à pizza', 'Derrière le four', 'Dessous des étagères côté cuisine', 'Clôture', 'Carte pizza'] as $t0) {
      if (row("SELECT id FROM chores WHERE site='ldb' AND title=? AND active=1", [$t0])) continue;
      q("INSERT INTO chores(site,title,info,service,photo_req,every_days,next_day,active) VALUES('ldb',?,'','soir',1,7,?,1)", [$t0, chore_period_pick('week', 'ldb', 0, true)]);
    }
  }
  if (!setting('chores_weekday_col')) { try { db()->exec('ALTER TABLE chores ADD COLUMN weekday TINYINT NULL'); } catch (Throwable $e) {} set_setting('chores_weekday_col', '1'); }
  if (!setting('chores_gonly_col')) { try { db()->exec('ALTER TABLE chores ADD COLUMN grp_only TINYINT DEFAULT 0'); } catch (Throwable $e) {} set_setting('chores_gonly_col', '1'); } // 1 = corvée pour le groupe (Sanah, Chloé, Fabiola…), comme les tâches « groupe »
  if (!setting('seed_400_filles_1') && setting('chores_gonly_col')) { set_setting('seed_400_filles_1', '1'); try { chores_seed_filles(); } catch (Throwable $e) {} }
  if (!setting('seed_400_filles_fix1') && setting('seed_400_filles_1')) { set_setting('seed_400_filles_fix1', '1'); try { // « Les étagères » (déjà faite cette semaine) doit revenir la semaine prochaine, pas dans deux semaines
    $nw = []; for ($i = 1; $i <= 10; $i++) { $ts = strtotime(today() . " 12:00:00 +$i day"); if ((int)date('N', $ts) <= 4 && (int)date('W', $ts) === (int)date('W', strtotime(today() . ' 12:00:00 +7 day'))) $nw[] = date('Y-m-d', $ts); }
    $c = row("SELECT id,next_day FROM chores WHERE site='400' AND title='Les étagères' AND grp_only=1 AND active=1");
    if ($c && $nw && !in_array($c['next_day'], $nw, true) && $c['next_day'] > end($nw)) q('UPDATE chores SET next_day=? WHERE id=?', [chore_least($nw, '400', (int)$c['id']), $c['id']]);
  } catch (Throwable $e) {} }
  if (!setting('seed_400_filles_both_1') && setting('seed_400_filles_1')) { set_setting('seed_400_filles_both_1', '1'); try { // la liste des filles : midi ou soir, au choix ; + frigo couloir / frigo boisson
    q("UPDATE chores SET service='both' WHERE site='400' AND grp_only=1 AND active=1");
    if (setting('tasks_group_col')) q("UPDATE tasks SET service='both' WHERE site='400' AND title='Le stock en haut' AND group_only=1 AND active=1");
    $dd = []; for ($i = 1; $i <= 3; $i++) { $ts = strtotime(today() . " 12:00:00 +$i day"); if ((int)date('N', $ts) <= 6 && date('W', $ts) === date('W', strtotime(today() . ' 12:00:00'))) $dd[] = date('Y-m-d', $ts); }
    if (!$dd) $dd[] = date('Y-m-d', strtotime(today() . ' 12:00:00 +1 day'));
    foreach (['Frigo couloir', 'Frigo boisson'] as $t0) { if (row("SELECT id FROM chores WHERE site='400' AND title=? AND active=1", [$t0])) continue;
      q("INSERT INTO chores(site,title,info,service,photo_req,every_days,next_day,grp_only,active) VALUES('400',?,'','both',1,7,?,1,1)", [$t0, chore_least($dd, '400', 0)]); }
  } catch (Throwable $e) {} }
  if (!setting('fusion_frigo_boisson_1') && setting('seed_400_filles_both_1')) { set_setting('fusion_frigo_boisson_1', '1'); try { // demande d'Emmanuel : « Nettoyer le frigo à boisson » et « Frigo boisson » (400) fusionnés en un seul ; Sanah l'a faite le 19/12 soir, donc plus pour Samuel
    $dup = row("SELECT id FROM chores WHERE site='400' AND title='Frigo boisson' AND active=1 ORDER BY id LIMIT 1");
    $main = row("SELECT id FROM chores WHERE site='400' AND active=1 AND title LIKE '%frigo%boisson%' AND title<>'Frigo boisson' ORDER BY id LIMIT 1");
    $isTask = false; if (!$main) { $main = row("SELECT id FROM tasks WHERE site='400' AND active=1 AND title LIKE '%frigo%boisson%' ORDER BY id LIMIT 1"); $isTask = (bool)$main; }
    if ($main && $dup) q('UPDATE chores SET active=0 WHERE id=?', [$dup['id']]); // masquée, jamais supprimée
    if ($main && !$dup) { /* rien à masquer */ }
    if ($main && !$isTask) { $c = row('SELECT * FROM chores WHERE id=?', [$main['id']]); if ($c && $c['last_done'] !== '2026-12-19') q('UPDATE chores SET last_done=?, next_day=?, notified_day=NULL, orig_day=NULL WHERE id=?', ['2026-12-19', chore_next_after_done(array_merge($c, ['last_done' => '2026-12-19'])), $c['id']]); }
    if (!$main && $dup) set_setting('fusion_frigo_boisson_1', ''); // rien trouvé à fusionner : on réessaie plus tard sans rien masquer
  } catch (Throwable $e) {} }
  if (!setting('seed_400_couloir_bainmarie_1') && setting('seed_400_filles_both_1')) { set_setting('seed_400_couloir_bainmarie_1', '1'); try { // demande d'Emmanuel (21/12) : « Frigo couloir » = 2 photos (intérieur / extérieur) ; le bain-marie du soir va dans la mise en place du lendemain (le nettoyage du bain-marie reste au midi seulement)
    q("UPDATE chores SET photo_req=2, info=? WHERE site='400' AND title='Frigo couloir' AND active=1", ["Photo 1 : l'intérieur / Photo 2 : l'extérieur"]);
    $m = row("SELECT id,title,info,photo_req FROM tasks WHERE site='400' AND active=1 AND title LIKE 'Mise en place lendemain%' ORDER BY id LIMIT 1");
    if ($m && stripos((string)$m['title'], 'bain') === false) {
      $nt = preg_match('~\)\s*$~u', (string)$m['title']) ? preg_replace('~\)\s*$~u', ', bain-marie)', (string)$m['title']) : $m['title'] . ' + bain-marie';
      $inf = trim((string)$m['info']); $inf .= ($inf !== '' ? "\n" : '') . 'Bain-marie : le remettre en place pour le lendemain (photo en plus).';
      q('UPDATE tasks SET title=?, info=?, photo_req=? WHERE id=?', [$nt, $inf, max(4, (int)$m['photo_req'] + 1), $m['id']]);
    }
  } catch (Throwable $e) {} }
  if (!setting('seed_400_frigo_saladette_1')) { set_setting('seed_400_frigo_saladette_1', '1'); try { // demande d'Emmanuel (28/12) : « Frigo sous saladette » au 400, midi ET soir, 2 photos obligatoires (extérieur + intérieur)
    foreach (['midi', 'soir'] as $sv0) { if (row("SELECT id FROM tasks WHERE site='400' AND service=? AND title='Frigo sous saladette' AND active=1", [$sv0])) continue;
      $pos = (int)(row("SELECT MAX(pos) m FROM tasks WHERE site='400' AND service=?", [$sv0])['m'] ?? 0) + 1;
      q("INSERT INTO tasks(site,service,title,info,photo_req,pos,active) VALUES('400',?,?,?,2,?,1)", [$sv0, 'Frigo sous saladette', "2 photos obligatoires :\nPhoto 1 : l'extérieur du frigo.\nPhoto 2 : l'intérieur du frigo.", $pos]); }
  } catch (Throwable $e) {} }
  if (!setting('seed_400_frigos_2photos_1') && setting('seed_400_filles_1')) { set_setting('seed_400_frigos_2photos_1', '1'); try { q("UPDATE chores SET photo_req=2 WHERE site='400' AND title='Sur les frigos' AND active=1"); } catch (Throwable $e) {} } // demande d'Emmanuel : 2 photos pour « Sur les frigos » (400)
  if (!setting('fix_ldb_meubles_20261218') && today() === '2026-12-18') { set_setting('fix_ldb_meubles_20261218', '1'); try { // demande d'Emmanuel : la corvée « Déplacer les meubles de cuisine… » (LDB), reportée par erreur de choix, revient aujourd'hui
    $c = row("SELECT * FROM chores WHERE site='ldb' AND active=1 AND title LIKE 'Déplacer les meubles de cuisine%' ORDER BY id LIMIT 1");
    if ($c) q('UPDATE chores SET next_day=?, service=?, svc_orig=NULL, notified_day=NULL WHERE id=?', [today(), !empty($c['svc_orig']) ? $c['svc_orig'] : $c['service'], $c['id']]);
  } catch (Throwable $e) {} }
  if (!setting('chores_both_all_1')) { set_setting('chores_both_all_1', '1'); try { // demande d'Emmanuel : toutes les corvées (hebdo, 15 jours, mensuelles) se font au midi OU au soir, au choix de l'équipe ; les grands nettoyages à plusieurs jours restent comme avant
    q("UPDATE chores SET service='both', svc_orig=NULL WHERE active=1 AND grp IS NULL AND service<>'both'");
  } catch (Throwable $e) {} }
  if (!setting('chores_rebal_1')) { set_setting('chores_rebal_1', '1'); try { $mv = chores_rebalance(); if ($mv) { set_setting('chore_rebal_log', now() . ' : ' . implode(' ; ', $mv)); push_admins('🔁 Corvées mieux réparties', count($mv) . ' corvée(s) déplacée(s) pour ne pas tout avoir le même jour : ' . implode(' ; ', array_slice($mv, 0, 12)), '/admin.html'); } } catch (Throwable $e) {} } // une fois : étale les corvées hebdomadaires déjà empilées sur le même jour
}
// 400 : liste hebdomadaire « pour les filles » (le groupe) : chaque tâche une fois par semaine, mélangées sur les jours ; « Le stock en haut » tous les 2 jours (lun., mer., ven.)
function chores_seed_filles(): void {
  $items = [['Sur les frigos', ''], ['Les toilettes', ''], ['Les nacos des toilettes', ''], ['La façade devant', ''], ['Dessous de la caisse', ''], ['En dessous des frigos', ''], ['Frigo blanc', '']]; // à faire cette semaine
  $done = [['La caisse', ''], ['Les étagères', '']]; // déjà cochées sur la feuille de la semaine du 14 au 19 : prochaine fois la semaine prochaine
  $ex = fn($t) => (bool)row("SELECT id FROM chores WHERE site='400' AND title=? AND active=1", [$t]);
  $days = []; $startOff = ((int)date('G') < 17) ? 0 : 1;
  for ($i = $startOff; $i <= 6; $i++) { $ts = strtotime(today() . " 12:00:00 +$i day"); $n = (int)date('N', $ts); if ($n <= 6 && date('W', $ts) === date('W', strtotime(today() . ' 12:00:00'))) $days[] = date('Y-m-d', $ts); }
  if (!$days) $days[] = date('Y-m-d', strtotime(today() . ' 12:00:00 +1 day'));
  shuffle($items); $k = 0;
  foreach ($items as [$t, $info]) { if ($ex($t)) continue; $d = $days[$k++ % count($days)];
    q("INSERT INTO chores(site,title,info,service,photo_req,every_days,next_day,grp_only,active) VALUES('400',?,?,'soir',1,7,?,1,1)", [$t, $info, $d]); }
  $nw = []; for ($i = 1; $i <= 14; $i++) { $ts = strtotime(today() . " 12:00:00 +$i day"); if ((int)date('N', $ts) <= 4 && (int)date('W', $ts) === (int)date('W', strtotime(today() . ' 12:00:00 +7 day'))) $nw[] = date('Y-m-d', $ts); }
  foreach ($done as [$t, $info]) { if ($ex($t) || !$nw) continue; $d = chore_least($nw, '400', 0);
    q("INSERT INTO chores(site,title,info,service,photo_req,every_days,next_day,grp_only,active) VALUES('400',?,?,'soir',1,7,?,1,1)", [$t, $info, $d]); }
}
// étale les corvées hebdomadaires empilées : par pizzeria, pas plus que la part équitable par jour (lundi à jeudi, dans les 7 jours qui viennent) ; rien n'est supprimé, seules des dates changent, et jamais celles d'aujourd'hui
function chores_rebalance(): array {
  $moves = []; $tom = date('Y-m-d', strtotime(today() . ' 12:00:00 +1 day'));
  $days = []; for ($i = 1; $i <= 7; $i++) { $t = strtotime(today() . " 12:00:00 +$i day"); if ((int)date('N', $t) <= 4) $days[] = date('Y-m-d', $t); }
  if (count($days) < 2) return [];
  foreach (['400', 'ldb'] as $site) {
    $cs = rows("SELECT * FROM chores WHERE site=? AND active=1 AND every_days=7 AND grp IS NULL AND (weekday IS NULL OR weekday=0) AND next_day IS NOT NULL AND next_day>=? ORDER BY id", [$site, $tom]);
    if (count($cs) < 3) continue;
    $cap = (int)ceil(count($cs) / count($days)); $cnt = array_fill_keys($days, 0); $by = array_fill_keys($days, []);
    foreach ($cs as $c) if (isset($cnt[$c['next_day']])) { $cnt[$c['next_day']]++; $by[$c['next_day']][] = $c; }
    foreach ($days as $d) {
      while ($cnt[$d] > $cap) {
        $k = array_rand($by[$d]); $c = $by[$d][$k]; array_splice($by[$d], $k, 1); $cnt[$d]--;
        $min = min($cnt); $best = null; foreach ($days as $d2) if ($cnt[$d2] === $min && $d2 !== $d) { $best = $d2; break; } // à égalité : le plus proche
        if ($best === null || $cnt[$best] >= $cnt[$d] + 1) { $cnt[$d]++; $by[$d][] = $c; break; }
        q('UPDATE chores SET next_day=?, notified_day=NULL, orig_day=NULL WHERE id=?', [$best, $c['id']]); $cnt[$best]++; $by[$best][] = $c;
        $moves[] = $c['title'] . ' (' . ($site === 'ldb' ? 'LDB' : '400') . ') ' . date('d/m', strtotime($d . ' 12:00:00')) . ' → ' . date('d/m', strtotime($best . ' 12:00:00'));
      }
    }
  }
  return $moves;
}
// prochain jour de la semaine donné (1=lundi … 6=samedi), strictement après aujourd'hui
function chore_weekday_next(int $wd): string {
  for ($i = 1; $i <= 7; $i++) { $t = strtotime(today() . " 12:00:00 +$i day"); if ((int)date('N', $t) === $wd) return date('Y-m-d', $t); }
  return date('Y-m-d', strtotime(today() . ' 12:00:00 +7 day'));
}
// Tire au hasard un jour du lundi au jeudi (de $from à $to jours d'aujourd'hui), en évitant si possible
// un jour déjà pris par une autre corvée de la même pizzeria
function chore_days(int $from, int $to): array {
  $c = [];
  for ($i = $from; $i <= $to; $i++) { $t = strtotime(today() . " 12:00:00 +$i day"); if ((int)date('N', $t) <= 4) $c[] = date('Y-m-d', $t); }
  return $c;
}
function chore_least(array $c, string $site, int $skipId): string { // parmi les jours possibles, celui qui a le moins de corvées (au hasard à égalité) : évite que tout tombe le même jour
  $cnt = array_fill_keys($c, 0);
  foreach (rows('SELECT next_day FROM chores WHERE site=? AND active=1 AND id<>? AND next_day IS NOT NULL', [$site, $skipId]) as $r) if (isset($cnt[$r['next_day']])) $cnt[$r['next_day']]++;
  $min = min($cnt); $best = array_keys(array_filter($cnt, fn($n) => $n === $min));
  return $best[array_rand($best)];
}
function chore_pick(int $from, int $to, string $site = '', int $skipId = 0): string {
  $c = chore_days($from, $to);
  return $site !== '' ? chore_least($c, $site, $skipId) : $c[array_rand($c)];
}
// jours (lundi à jeudi) de la semaine ou du mois prochain ; $now = vrai : le reste de la période en cours (dès demain)
function chore_period_days(string $kind, bool $now = false): array {
  $c = [];
  if ($kind === 'week') {
    $mon = strtotime(today() . ' 12:00:00 monday this week'); $from = $now ? strtotime(today() . ' 12:00:00 +1 day') : strtotime('+7 day', $mon);
    for ($i = 0; $i < 14; $i++) { $t = strtotime("+$i day", $now ? $from : $from); if ((int)date('N', $t) <= 4 && ($now ? date('oW', $t) === date('oW', strtotime(today() . ' 12:00:00')) : date('oW', $t) === date('oW', strtotime('+7 day', $mon)))) $c[] = date('Y-m-d', $t); }
  } else {
    $m = $now ? date('Y-m', strtotime(today() . ' 12:00:00')) : date('Y-m', strtotime(date('Y-m-01', strtotime(today() . ' 12:00:00')) . ' +1 month'));
    $from = $now ? strtotime(today() . ' 12:00:00 +1 day') : strtotime($m . '-01 12:00:00');
    for ($i = 0; $i < 40; $i++) { $t = strtotime("+$i day", $from); if (date('Y-m', $t) === $m && (int)date('N', $t) <= 4) $c[] = date('Y-m-d', $t); }
  }
  return $c;
}
function chore_period_pick(string $kind, string $site, int $skipId, bool $now = false): string {
  $c = chore_period_days($kind, $now);
  if (!$c) $c = chore_period_days($kind, false);
  return chore_least($c, $site, $skipId);
}
function chore_next_after_done(array $c): string {
  if (!empty($c['grp'])) {
    $s = chore_grp_state((string)$c['grp']);
    if (empty($s['next'])) { $e = max(7, (int)$c['every_days']); $b = !empty($s['start']) ? max(0, (int)round((strtotime($s['start'] . ' 12:00:00') - strtotime(today() . ' 12:00:00')) / 86400)) : 0; $s['next'] = chore_grp_pick(max(1, $b + $e - 1), $b + $e + 5); chore_grp_save((string)$c['grp'], $s); }
    return date('Y-m-d', strtotime($s['next'] . ' 12:00:00 +' . (int)($c['day_off'] ?? 0) . ' day'));
  }
  if (!empty($c['weekday'])) return chore_weekday_next((int)$c['weekday']);
  if ((int)$c['every_days'] === 7) return chore_period_pick('week', (string)$c['site'], (int)$c['id']);
  if ((int)$c['every_days'] === 30) return chore_period_pick('month', (string)$c['site'], (int)$c['id']);
  $e = max(7, (int)$c['every_days']);
  return chore_pick($e, $e + 6, (string)$c['site'], (int)$c['id']);
}

// ---------- photos ----------
function save_photo(array $file, string $prefix, bool $hires = false): ?string { // $hires : factures et bons de livraison, petits caractères à garder lisibles pour l'IA
  if (empty($file['tmp_name']) || $file['error'] !== UPLOAD_ERR_OK || $file['size'] > 15 * 1024 * 1024) return null;
  $info = @getimagesize($file['tmp_name']);
  if (!$info) return null;
  $src = match ($info[2]) { IMAGETYPE_JPEG => @imagecreatefromjpeg($file['tmp_name']), IMAGETYPE_PNG => @imagecreatefrompng($file['tmp_name']), IMAGETYPE_WEBP => @imagecreatefromwebp($file['tmp_name']), default => false };
  if (!$src) return null;
  if ($info[2] === IMAGETYPE_JPEG && function_exists('exif_read_data')) {
    $ex = @exif_read_data($file['tmp_name']);
    $o = $ex['Orientation'] ?? 1;
    if ($o == 3) $src = imagerotate($src, 180, 0);
    elseif ($o == 6) $src = imagerotate($src, -90, 0);
    elseif ($o == 8) $src = imagerotate($src, 90, 0);
  }
  $w = imagesx($src); $h = imagesy($src); $max = $hires ? 2400 : 1280;
  if (max($w, $h) > $max) {
    $r = $max / max($w, $h);
    $dst = imagecreatetruecolor((int)($w * $r), (int)($h * $r));
    imagecopyresampled($dst, $src, 0, 0, 0, 0, (int)($w * $r), (int)($h * $r), $w, $h);
    $src = $dst;
  }
  $dir = DATA_DIR . '/photos/' . date('Y-m');
  if (!is_dir($dir)) mkdir($dir, 0755, true);
  $name = date('Y-m') . '/' . $prefix . '_' . bin2hex(random_bytes(6)) . '.jpg';
  imagejpeg($src, DATA_DIR . '/photos/' . $name, $hires ? 88 : 78);
  return $name;
}
function del_photos(?string $names): void { foreach (explode(',', (string)$names) as $n) del_photo($n); }
function ensure_check_photos(): void {
  static $d = false; if ($d) return; $d = true;
  if (db()->getAttribute(PDO::ATTR_DRIVER_NAME) !== 'sqlite' && !setting('checks_photo_text')) { try { db()->exec('ALTER TABLE checks MODIFY photo TEXT NULL'); set_setting('checks_photo_text', '1'); } catch (Throwable $e) {} }
}
function ensure_ai_cols(): void {
  static $d = false; if ($d) return; $d = true;
  if (!setting('checks_ai_col')) { try { db()->exec('ALTER TABLE checks ADD COLUMN ai_note VARCHAR(220) NULL'); } catch (Throwable $e) {} set_setting('checks_ai_col', '1'); }
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY'; $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  db()->exec("CREATE TABLE IF NOT EXISTS photo_rv(id $ai, service_id INT, task_id INT, task_title VARCHAR(200), site VARCHAR(10), svc VARCHAR(10), day VARCHAR(10), user_id INT, user_name VARCHAR(100), photo TEXT NULL, ai_note VARCHAR(220) NULL, asked_to INT NULL, status VARCHAR(8) DEFAULT 'pending', why VARCHAR(200) NULL, by_name VARCHAR(100) NULL, decided_at VARCHAR(19) NULL, created_at VARCHAR(19))$tail");
  if (!setting('checks_rv_col')) { foreach (['rv VARCHAR(8) NULL', 'rv_by VARCHAR(100) NULL', 'rv_at VARCHAR(19) NULL'] as $c) { try { db()->exec('ALTER TABLE checks ADD COLUMN ' . $c); } catch (Throwable $e) {} } set_setting('checks_rv_col', '1'); }
}
// choisit un modèle Gemini rapide encore disponible (la liste des modèles change souvent chez Google)
function gemini_models(string $key, bool $quality = false): array { // $quality : les modèles complets d'abord (meilleure lecture des factures), les « lite » en secours
  $ch = curl_init('https://generativelanguage.googleapis.com/v1beta/models?pageSize=200');
  curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8, CURLOPT_CONNECTTIMEOUT => 4, CURLOPT_HTTPHEADER => ['x-goog-api-key: ' . $key]]);
  $res = curl_exec($ch); curl_close($ch); $j = json_decode((string)$res, true); $c = [];
  foreach ($j['models'] ?? [] as $m) {
    $n = preg_replace('~^models/~', '', (string)($m['name'] ?? ''));
    if (!preg_match('~^gemini-(\d+(?:\.\d+)?)-flash(-lite)?$~', $n, $x)) continue; // modèles stables « flash » : ni preview, ni image, ni audio
    if (!in_array('generateContent', $m['supportedGenerationMethods'] ?? [], true)) continue;
    $c[] = [$n, $x[1], !empty($x[2])];
  }
  if ($quality) usort($c, fn($a, $b) => ($a[2] <=> $b[2]) ?: version_compare($b[1], $a[1]));
  else usort($c, fn($a, $b) => ($b[2] <=> $a[2]) ?: version_compare($b[1], $a[1])); // « lite » d'abord (le moins cher), version la plus récente
  return array_column($c, 0);
}
// appel à Gemini (formule gratuite de Google). Retourne [ok(bool|null), pourquoi, erreur]. null = pas de verdict (panne, quota, clé absente) : on laisse passer.
function gemini_ask_g(string $prompt, ?string $jpegPath = null): array {
  $key = setting('gemini_key', ''); if ($key === '' || !function_exists('curl_init')) return [null, '', 'pas de clé'];
  $parts = [['text' => $prompt]];
  if ($jpegPath) { $b = @file_get_contents($jpegPath); if ($b === false) return [null, '', 'photo illisible']; $parts[] = ['inline_data' => ['mime_type' => 'image/jpeg', 'data' => base64_encode($b)]]; }
  $body = json_encode(['contents' => [['role' => 'user', 'parts' => $parts]], 'generationConfig' => ['temperature' => 0, 'maxOutputTokens' => 800, 'responseMimeType' => 'application/json']]);
  $err = ''; $stop = false;
  $models = array_filter([setting('gemini_model', '')]) ?: [];
  $tried = false;
  retry:
  if (!$models) { $models = array_slice(gemini_models($key), 0, 3); $tried = true; if (!$models) return [null, '', 'aucun modèle disponible pour cette clé']; }
  foreach ($models as $model) {
    $urls = ['https://generativelanguage.googleapis.com/v1beta/models/' . $model . ':generateContent']; // clés AI Studio (« AIza » ou « AQ. »)
    if (strncmp($key, 'AQ.', 3) === 0) $urls[] = 'https://aiplatform.googleapis.com/v1/publishers/google/models/' . $model . ':generateContent'; // secours : clé Google Cloud express
    $stop = false;
    foreach ($urls as $url) {
      $ch = curl_init($url);
      curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8, CURLOPT_CONNECTTIMEOUT => 4,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'x-goog-api-key: ' . $key]]);
      $res = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
      $j = json_decode((string)$res, true);
      if ($code === 200 && isset($j['candidates'][0]['content']['parts'][0]['text'])) {
        $t = json_decode($j['candidates'][0]['content']['parts'][0]['text'], true);
        if (is_array($t) && array_key_exists('ok', $t)) { set_setting('gemini_model', $model); $GLOBALS['gemini_tip'] = mb_substr(trim((string)($t['tip'] ?? '')), 0, 110); return [(bool)$t['ok'], mb_substr((string)($t['why'] ?? ''), 0, 160), '']; }
        return [null, '', 'réponse inattendue'];
      }
      $err = 'HTTP ' . $code . (isset($j['error']['message']) ? ' : ' . mb_substr((string)$j['error']['message'], 0, 140) : '');
      if (in_array($code, [401, 403], true)) continue; // autre service pour les clés « AQ. »
      if ($code !== 404 && $code !== 400) $stop = true; // quota, panne… : inutile d'insister
      break;
    }
    if ($stop) break;
  }
  if (!$tried && !$stop && $err !== '' && strpos($err, 'HTTP 404') !== false) { set_setting('gemini_model', ''); $models = []; goto retry; } // modèle retiré : on en cherche un autre
  return [null, '', $err];
}
function del_photo(?string $name): void {
  if ($name && preg_match('~^[0-9]{4}-[0-9]{2}/[A-Za-z0-9_]+\.jpg$~', $name)) @unlink(DATA_DIR . '/photos/' . $name);
}

// ---------- alertes, mail, push ----------
function smtp_send(string $to, string $subject, string $body, string &$err): bool {
  $user = setting('smtp_user', ''); $pass = setting('smtp_pass', '');
  $f = @stream_socket_client('tcp://smtp.gmail.com:587', $en, $es, 15);
  if (!$f) { $err = "Connexion impossible ($es)"; return false; }
  stream_set_timeout($f, 15);
  $rd = function () use ($f) { $r = ''; while (($l = fgets($f, 515)) !== false) { $r .= $l; if (strlen($l) < 4 || $l[3] === ' ') break; } return $r; };
  $cmd = function (string $c, string $ok) use ($f, $rd, &$err) { fwrite($f, $c . "\r\n"); $r = $rd(); if (strpos($r, $ok) !== 0) { $err = trim($r); return false; } return true; };
  $r = $rd(); if (strpos($r, '220') !== 0) { $err = trim($r); return false; }
  if (!$cmd('EHLO pizzamudio.re', '250') || !$cmd('STARTTLS', '220')) return false;
  if (!stream_socket_enable_crypto($f, true, STREAM_CRYPTO_METHOD_TLS_CLIENT)) { $err = 'TLS impossible'; return false; }
  if (!$cmd('EHLO pizzamudio.re', '250') || !$cmd('AUTH LOGIN', '334') || !$cmd(base64_encode($user), '334') || !$cmd(base64_encode($pass), '235')) return false;
  if (!$cmd("MAIL FROM:<$user>", '250') || !$cmd("RCPT TO:<$to>", '250') || !$cmd('DATA', '354')) return false;
  $msg = "From: Pizza Mudio <$user>\r\nTo: <$to>\r\nSubject: =?UTF-8?B?" . base64_encode($subject) . "?=\r\nDate: " . date('r') . "\r\nMIME-Version: 1.0\r\nContent-Type: text/plain; charset=UTF-8\r\nContent-Transfer-Encoding: base64\r\n\r\n" . chunk_split(base64_encode($body));
  fwrite($f, $msg . "\r\n.\r\n");
  $r = $rd(); $ok = strpos($r, '250') === 0; if (!$ok) $err = trim($r);
  fwrite($f, "QUIT\r\n"); fclose($f);
  return $ok;
}
function send_mail(string $to, string $subject, string $body, string &$err = ''): bool {
  if (setting('smtp_user', '') !== '' && setting('smtp_pass', '') !== '') return smtp_send($to, $subject, $body, $err);
  $h = "From: " . MAIL_FROM . "\r\nContent-Type: text/plain; charset=UTF-8\r\n";
  $ok = @mail($to, '=?UTF-8?B?' . base64_encode($subject) . '?=', $body, $h);
  if (!$ok) $err = 'Envoi refusé par le serveur.';
  return $ok;
}
function mail_owner(string $subject, string $body): void { send_mail(OWNER_MAIL, $subject, $body); }
function new_alert(string $kind, string $site, string $msg, bool $mail = true): void {
  global $SITES;
  q('INSERT INTO alerts(kind,site,msg,created_at) VALUES(?,?,?,?)', [$kind, $site, $msg, now()]);
  $label = $SITES[$site]['name'] ?? ($site ?: 'Pizza Mudio');
  // plus d'e-mail d'alerte (demande d'Emmanuel) : les alertes arrivent par notification et dans l'onglet Alertes
  push_admins("⚠ $label", $msg, '/admin.html#alertes');
  if ($kind === 'inactif') push_roles(['manager'], "⚠ $label", $msg, '/admin.html', 'latest_push_mgr');
}
function ensure_user_cols(): void {
  static $done = false; if ($done) return; $done = true;
  try { db()->exec('ALTER TABLE users ADD COLUMN temp_notify TINYINT DEFAULT 0'); } catch (Throwable $e) {}
  if (!setting('users_statsfrom_col')) { try { db()->exec('ALTER TABLE users ADD COLUMN stats_from VARCHAR(19) NULL'); } catch (Throwable $e) {} set_setting('users_statsfrom_col', '1'); }
  if (!setting('users_creator_col')) { try { db()->exec('ALTER TABLE users ADD COLUMN created_by VARCHAR(100) NULL'); } catch (Throwable $e) {} set_setting('users_creator_col', '1'); }
  if (!setting('users_phone_col')) { try { db()->exec('ALTER TABLE users ADD COLUMN phone VARCHAR(30) NULL'); } catch (Throwable $e) {} set_setting('users_phone_col', '1'); }
  if (!setting('users_tempacc_col')) { try { db()->exec('ALTER TABLE users ADD COLUMN temp_access TINYINT DEFAULT 0'); } catch (Throwable $e) {} try { q("UPDATE users SET temp_access=1 WHERE temp_notify=1 OR (role='manager' AND name LIKE '%rôme%')"); } catch (Throwable $e) {} set_setting('users_tempacc_col', '1'); }
  if (!setting('users_fixedonly_col')) { try { db()->exec('ALTER TABLE users ADD COLUMN fixed_only TINYINT DEFAULT 0'); } catch (Throwable $e) {} set_setting('users_fixedonly_col', '1'); }
  if (!setting('users_tour_col')) { try { db()->exec('ALTER TABLE users ADD COLUMN tour_seen TINYINT DEFAULT 0'); } catch (Throwable $e) {} set_setting('users_tour_col', '1'); }
}
// notification aux comptes marqués « températures » (hors gérant, qui a déjà ses alertes)
function push_flagged(string $title, string $body, string $url): void {
  ensure_user_cols();
  $j = json_encode(['title' => $title, 'body' => $body, 'url' => $url, 'at' => now()], JSON_UNESCAPED_UNICODE);
  set_setting('latest_push_staff', $j); set_setting('latest_push_mgr', $j);
  $subs = rows("SELECT s.id,s.endpoint FROM push_subs s JOIN users u ON u.id=s.user_id WHERE u.temp_notify=1 AND u.active=1 AND u.role<>'admin'");
  foreach ($subs as $s) {
    $code = push_one($s['endpoint']);
    if ($code === 404 || $code === 410) q('DELETE FROM push_subs WHERE id=?', [$s['id']]);
  }
}
// ---------- Telegram (en plus des notifications ; ne remplace rien) ----------
function tg_call(string $method, array $data = []): ?array {
  $t = setting('tg_token', ''); if ($t === '' || !function_exists('curl_init')) return null;
  $ch = curl_init('https://api.telegram.org/bot' . $t . '/' . $method);
  curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => http_build_query($data), CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 8]);
  $r = curl_exec($ch); curl_close($ch);
  $j = is_string($r) ? json_decode($r, true) : null;
  return is_array($j) ? $j : null;
}
function tg_hook(): bool { // branche Telegram sur tg.php (pour recevoir les clics sur Valider / Refuser)
  if (setting('tg_secret', '') === '') set_setting('tg_secret', bin2hex(random_bytes(16)));
  $r = tg_call('setWebhook', ['url' => 'https://' . ($_SERVER['HTTP_HOST'] ?? 'equipe.pizzamudio.re') . '/tg.php', 'secret_token' => setting('tg_secret', ''), 'allowed_updates' => json_encode(['callback_query', 'message', 'my_chat_member'])]);
  return !empty($r['ok']);
}
// où écrire à cette personne : le groupe commun (gérant + responsable) s'il est choisi, sinon sa conversation privée
function tg_dest(int $uid): string {
  $c = setting('tg_chat_' . $uid, ''); if ($c === '') return '';
  $g = setting('tg_group', '');
  if ($g !== '') { $r = row('SELECT role FROM users WHERE id=?', [$uid]); if ($r && in_array($r['role'], ['admin', 'manager'], true)) return $g; }
  return $c;
}
function tg_send_user(int $uid, string $title, string $body): bool {
  static $sent = [];
  try {
    $chat = tg_dest($uid); if ($chat === '' || setting('tg_token', '') === '') return false;
    $k = md5($chat . '|' . $title . '|' . $body); if (isset($sent[$k])) return true; // groupe : un seul message même si deux personnes sont concernées
    $r = tg_call('sendMessage', ['chat_id' => $chat, 'text' => $title . "\n" . $body]);
    return $sent[$k] = !empty($r['ok']);
  } catch (Throwable $e) { return false; }
}
// l'appli coupe ses propres notifications pour cette personne seulement si Telegram est relié ET que le gérant l'a demandé (réversible)
function push_off(int $uid): bool { return setting('push_off_' . $uid, '') === '1' && setting('tg_chat_' . $uid, '') !== '' && setting('tg_token', '') !== ''; }
// photo à vérifier : la photo arrive dans Telegram avec les boutons Valider / Refuser
function tg_verif_send(int $uid, int $rid, string $caption): bool {
  try {
    static $vs = []; $chat = tg_dest($uid); $t = setting('tg_token', ''); if ($chat === '' || $t === '' || !function_exists('curl_init')) return false;
    if (isset($vs[$chat . '|' . $rid])) return true; $vs[$chat . '|' . $rid] = true;
    $r = row('SELECT photo FROM photo_rv WHERE id=?', [$rid]); $f = $r ? trim(explode(',', (string)$r['photo'])[0]) : '';
    $kb = json_encode(['inline_keyboard' => [[['text' => '✅ Valider', 'callback_data' => "v:ok:$rid"]], [['text' => '❌ Floue', 'callback_data' => "v:b:$rid"], ['text' => '❌ Mal cadrée', 'callback_data' => "v:c:$rid"], ['text' => '❌ Pas fait', 'callback_data' => "v:d:$rid"]]]], JSON_UNESCAPED_UNICODE);
    if ($f !== '' && preg_match('~^[0-9]{4}-[0-9]{2}/[A-Za-z0-9_]+\.jpg$~', $f) && is_file(DATA_DIR . '/photos/' . $f)) {
      $ch = curl_init('https://api.telegram.org/bot' . $t . '/sendPhoto');
      curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => ['chat_id' => $chat, 'caption' => mb_substr($caption, 0, 900), 'reply_markup' => $kb, 'photo' => new CURLFile(DATA_DIR . '/photos/' . $f, 'image/jpeg', 'photo.jpg')], CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20]);
      $out = curl_exec($ch); curl_close($ch); $j = is_string($out) ? json_decode($out, true) : null;
      if (!empty($j['ok'])) return true;
    }
    $j = tg_call('sendMessage', ['chat_id' => $chat, 'text' => $caption, 'reply_markup' => $kb]);
    return !empty($j['ok']);
  } catch (Throwable $e) { return false; }
}
// ----- l'IA des photos apprend des décisions des responsables (Jérôme, Emmanuel) -----
// 1) pour la tâche regardée : les dernières décisions sont relues À CHAQUE photo (toujours à jour)
// 2) règles générales : résumées par l'IA toutes les 3 h s'il y a de nouvelles décisions (cron) ; 3) règles écrites à la main par le patron
function ai_lessons(string $title): string {
  try {
    ensure_ai_cols(); $o = '';
    $house = trim((string)setting('ai_house', '')); if ($house !== '') $o .= "\nRÈGLES DU PATRON (prioritaires, à respecter strictement) :\n" . mb_substr($house, 0, 900) . "\n";
    $gen = trim((string)setting('ai_rules', '')); if ($gen !== '') $o .= "\nRÈGLES APPRISES DES DÉCISIONS RÉCENTES DES RESPONSABLES :\n" . mb_substr($gen, 0, 1300) . "\n";
    $rs = rows("SELECT status,why,ai_note,by_name,decided_at FROM photo_rv WHERE task_title=? AND status IN ('ok','no') AND decided_at>=? ORDER BY decided_at DESC LIMIT 6", [$title, date('Y-m-d H:i:s', strtotime('-90 days'))]);
    if ($rs) {
      $o .= "\nDÉCISIONS RÉCENTES DES RESPONSABLES POUR CETTE TÂCHE (la plus récente d'abord) :\n";
      foreach ($rs as $r) { $d = date('d/m', strtotime((string)$r['decided_at'])); $by = explode(' ', (string)$r['by_name'])[0];
        $o .= $r['status'] === 'ok' ? '- ' . $d . ' : ' . $by . ' a ACCEPTÉ une photo que tu avais jugée douteuse (« ' . mb_substr((string)$r['ai_note'], 0, 120) . ' ») : tu étais trop sévère sur ce point.' . "\n"
                                    : '- ' . $d . ' : ' . $by . ' a REFUSÉ une photo : « ' . mb_substr((string)$r['why'], 0, 140) . ' ».' . "\n"; }
    }
    return $o === '' ? '' : $o . "Les responsables ont le dernier mot : aligne ton verdict sur leurs décisions et règles ci-dessus quand le cas est semblable.";
  } catch (Throwable $e) { return ''; }
}
function ai_rules_refresh(bool $force = false): string { // résumé des décisions des 30 derniers jours en règles courtes ; retourne un message d'état
  ensure_ai_cols();
  $mx = (int)(row("SELECT MAX(id) m FROM photo_rv WHERE status IN ('ok','no')")['m'] ?? 0);
  if (!$force && ($mx <= (int)setting('ai_rules_mx', '0') || time() - (int)setting('ai_rules_ts', '0') < 10800)) return 'rien de nouveau';
  $rs = rows("SELECT task_title,status,why,ai_note,site FROM photo_rv WHERE status IN ('ok','no') AND decided_at>=? ORDER BY decided_at DESC LIMIT 120", [date('Y-m-d H:i:s', strtotime('-30 days'))]);
  if (count($rs) < 2) return 'pas assez de décisions';
  $l = ''; foreach ($rs as $r) $l .= '- ' . $r['task_title'] . ' (' . $r['site'] . ') | ' . ($r['status'] === 'ok' ? 'ACCEPTÉE par le responsable (l\'IA doutait : ' . mb_substr((string)$r['ai_note'], 0, 100) . ')' : 'REFUSÉE par le responsable : ' . mb_substr((string)$r['why'], 0, 120)) . "\n";
  $prompt = "Tu aides une pizzeria. Une IA contrôle les photos de preuve des tâches de nettoyage. Quand elle doute, un responsable décide. Voici ses décisions récentes :\n" . $l . "\nÉcris au maximum 10 règles COURTES (une par ligne, commençant par « - ») qui disent à l'IA ce que les responsables ACCEPTENT et ce qu'ils REFUSENT, par type de tâche. Regroupe les cas semblables, ne recopie pas chaque décision, n'invente rien : une règle doit s'appuyer sur au moins une décision ci-dessus. Pas d'introduction ni de conclusion.";
  [$t, $e] = gemini_text($prompt, 900, 0.2);
  if ($t === null || trim($t) === '') return 'IA indisponible : ' . $e;
  $t = mb_substr(trim($t), 0, 1500);
  $prev = trim((string)setting('ai_rules', '')); if ($prev !== '') set_setting('ai_rules_hist', mb_substr(setting('ai_rules_at', '') . " :\n" . $prev . "\n------\n" . setting('ai_rules_hist', ''), 0, 20000)); // anciennes versions gardées
  set_setting('ai_rules', $t); set_setting('ai_rules_ts', (string)time()); set_setting('ai_rules_mx', (string)$mx); set_setting('ai_rules_at', now());
  return 'mis à jour';
}
// décision sur une photo (appli ou Telegram) : même effet des deux côtés
function verif_apply(array $r, string $byName, bool $ok, string $why = ''): void {
  $sv = row('SELECT closed_at FROM services WHERE id=?', [$r['service_id']]);
  if ($ok) {
    q("UPDATE photo_rv SET status='ok', by_name=?, decided_at=? WHERE id=?", [$byName, now(), $r['id']]);
    q("UPDATE checks SET rv='ok', rv_by=?, rv_at=? WHERE service_id=? AND task_id=?", [$byName, now(), $r['service_id'], $r['task_id']]);
    push_user((int)$r['user_id'], '✅ Photo validée', 'Ta photo « ' . $r['task_title'] . ' » a été acceptée par ' . explode(' ', $byName)[0] . '.', '/');
    return;
  }
  $why = mb_substr(trim($why), 0, 190); if ($why === '') $why = 'Photo pas assez claire, reprends-la.';
  q("UPDATE photo_rv SET status='no', why=?, by_name=?, decided_at=? WHERE id=?", [$why, $byName, now(), $r['id']]);
  if (!empty($sv['closed_at'])) q("UPDATE checks SET rv='no', rv_by=?, rv_at=? WHERE service_id=? AND task_id=?", [$byName, now(), $r['service_id'], $r['task_id']]);
  else q('DELETE FROM checks WHERE service_id=? AND task_id=?', [$r['service_id'], $r['task_id']]);
  push_user((int)$r['user_id'], '📸 Photo refusée', 'Refais la tâche « ' . $r['task_title'] . ' » : ' . $why . ' (refusé par ' . explode(' ', $byName)[0] . ')', '/');
}
function tg_send_role(string $role, string $title, string $body): void {
  try {
    if (setting('tg_token', '') === '') return;
    foreach (rows('SELECT id FROM users WHERE role=? AND active=1', [$role]) as $r) tg_send_user((int)$r['id'], $title, $body);
  } catch (Throwable $e) {}
}
function b64u(string $s): string { return rtrim(strtr(base64_encode($s), '+/', '-_'), '='); }
function b64ud(string $s): string { return base64_decode(strtr($s, '-_', '+/')); }
function vapid_pem(): string {
  $d = bin2hex(b64ud(VAPID_PRIVATE)); $pub = bin2hex(b64ud(VAPID_PUBLIC));
  $der = hex2bin('30770201010420' . $d . 'a00a06082a8648ce3d030107a144034200' . $pub);
  return "-----BEGIN EC PRIVATE KEY-----\n" . chunk_split(base64_encode($der), 64, "\n") . "-----END EC PRIVATE KEY-----\n";
}
function vapid_jwt(string $aud): string {
  $h = b64u(json_encode(['typ' => 'JWT', 'alg' => 'ES256']));
  $c = b64u(json_encode(['aud' => $aud, 'exp' => time() + 12 * 3600, 'sub' => 'mailto:' . MAIL_FROM]));
  openssl_sign("$h.$c", $der, vapid_pem(), OPENSSL_ALGO_SHA256);
  // DER -> r||s (64 octets)
  $o = 3; $rl = ord($der[$o]); $r = substr($der, $o + 1, $rl); $o += 1 + $rl + 1; $sl = ord($der[$o]); $s = substr($der, $o + 1, $sl);
  $r = str_pad(ltrim($r, "\0"), 32, "\0", STR_PAD_LEFT); $s = str_pad(ltrim($s, "\0"), 32, "\0", STR_PAD_LEFT);
  return "$h.$c." . b64u($r . $s);
}
function push_one(string $endpoint): int {
  $p = parse_url($endpoint);
  $aud = $p['scheme'] . '://' . $p['host'];
  $ch = curl_init($endpoint);
  curl_setopt_array($ch, [
    CURLOPT_POST => true, CURLOPT_POSTFIELDS => '', CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10,
    CURLOPT_HTTPHEADER => ['TTL: 86400', 'Urgency: high', 'Content-Length: 0',
      'Authorization: vapid t=' . vapid_jwt($aud) . ', k=' . VAPID_PUBLIC],
  ]);
  curl_exec($ch);
  $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
  curl_close($ch);
  return $code;
}
// Le contenu de la notification est lu par le service worker (api.php?a=latest) : push sans charge utile.
function push_roles(array $roles, string $title, string $body, string $url, string $key): void {
  set_setting($key, json_encode(['title' => $title, 'body' => $body, 'url' => $url, 'at' => now()], JSON_UNESCAPED_UNICODE));
  $in = implode(',', array_fill(0, count($roles), '?'));
  $subs = rows("SELECT s.id,s.endpoint,u.id uid FROM push_subs s JOIN users u ON u.id=s.user_id WHERE u.role IN ($in) AND u.active=1", $roles);
  $tgok = [];
  if (setting('tg_token', '') !== '' && empty($GLOBALS['tg_none'])) foreach (rows("SELECT id FROM users WHERE role IN ($in) AND role IN ('manager','admin') AND active=1", $roles) as $m) $tgok[(int)$m['id']] = tg_send_user((int)$m['id'], $title, $body);
  foreach ($subs as $s) {
    if (push_off((int)$s['uid']) && !empty($tgok[(int)$s['uid']])) continue; // Telegram l'a bien reçu : pas de doublon dans l'appli
    $code = push_one($s['endpoint']);
    if ($code === 404 || $code === 410) q('DELETE FROM push_subs WHERE id=?', [$s['id']]);
  }
}
// notification à une seule personne (le contenu est lu par le service worker via api.php?a=latest)
function push_user(int $uid, string $title, string $body, string $url): void {
  set_setting('latest_push_u' . $uid, json_encode(['title' => $title, 'body' => $body, 'url' => $url, 'at' => now()], JSON_UNESCAPED_UNICODE));
  $codes = [];
  $tg = !empty($GLOBALS['tg_none']) ? false : (empty($GLOBALS['tg_skip']) ? tg_send_user($uid, $title, $body) : !empty($GLOBALS['tg_skip_ok'][$uid])); // tg_none : rappel de routine, pas dans le groupe Telegram (la notif de l'appli part normalement)
  if (!(push_off($uid) && $tg)) { // Telegram a bien reçu et l'appli est coupée pour lui : on n'envoie pas deux fois
    foreach (rows('SELECT s.id,s.endpoint FROM push_subs s JOIN users u ON u.id=s.user_id WHERE u.id=? AND u.active=1', [$uid]) as $s) {
      $code = push_one($s['endpoint']); $codes[] = $code;
      if ($code === 404 || $code === 410) q('DELETE FROM push_subs WHERE id=?', [$s['id']]);
    }
  }
  set_setting('push_res_u' . $uid, json_encode(['at' => now(), 'title' => mb_substr($title, 0, 40), 'subs' => count($codes), 'codes' => $codes])); // trace : permet de voir si l'envoi a marché (aucun appareil inscrit = personne ne reçoit rien)
}
function notify_planning(int $uid): void {
  global $u;
  if (!$uid || ($u && (int)$u['id'] === $uid)) return;
  ensure_planning();
  $tot = 0; $n = 0;
  foreach (rows('SELECT t_from,t_to FROM shifts WHERE user_id=?', [$uid]) as $r) {
    $a = (int)substr($r['t_from'], 0, 2) * 60 + (int)substr($r['t_from'], 3, 2); $b = (int)substr($r['t_to'], 0, 2) * 60 + (int)substr($r['t_to'], 3, 2);
    $tot += max(0, $b - $a); $n++;
  }
  $body = $n ? sprintf('Ton planning a changé. Total : %dh%02d par semaine. Ouvre l\'appli pour voir tes horaires.', intdiv($tot, 60), $tot % 60) : 'Ton planning a changé : plus aucun horaire prévu pour le moment.';
  push_user($uid, 'Planning modifié', $body, '/');
}
function push_admins(string $title, string $body, string $url): void { push_roles(['admin'], $title, $body, $url, 'latest_push'); }
// fin de service : gérant ET responsables
function push_closure(string $title, string $body, string $url): void {
  set_setting('latest_push_mgr', json_encode(['title' => $title, 'body' => $body, 'url' => $url, 'at' => now()], JSON_UNESCAPED_UNICODE));
  push_roles(['admin'], $title, $body, $url, 'latest_push');
  push_roles(['manager'], $title, $body, $url, 'latest_push_mgr');
}
// relevés de températures obligatoires pour chaque service (midi : avant 16h, soir : un nouveau relevé à partir de 16h)
function temps_from(string $svc): string { return today() . (($svc === 'soir' && today() >= '2026-12-02') ? ' 16:00:00' : ' 00:00:00'); } // début de la période d'un relevé valable pour ce service
function missing_temps(string $site, string $svc): array {
  // midi : un relevé de la journée suffit ; soir : un nouveau relevé est obligatoire après 16h (à partir du 2 décembre 2026, pour ne pas bloquer la clôture du soir déjà en cours)
  $from = temps_from($svc); $to = today() . ' 23:59:59';
  $m = [];
  foreach (rows('SELECT id,name FROM equips WHERE site=? AND active=1 ORDER BY pos,id', [$site]) as $e)
    if (!row('SELECT id FROM temps WHERE equip_id=? AND created_at>=? AND created_at<=?', [$e['id'], $from, $to])) $m[] = $e['name'];
  return $m;
}

// ---------- schéma ----------
function ensure_schema(): void {
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  $t = [
    "CREATE TABLE IF NOT EXISTS users(id $ai, email VARCHAR(190) UNIQUE, name VARCHAR(100), pass_hash VARCHAR(255) NULL, role VARCHAR(10) DEFAULT 'staff', active TINYINT DEFAULT 1, invite_token VARCHAR(64) NULL, created_at VARCHAR(19))$tail",
    "CREATE TABLE IF NOT EXISTS tasks(id $ai, site VARCHAR(10), service VARCHAR(10), title VARCHAR(200), info TEXT NULL, photo_req TINYINT DEFAULT 0, pos INT DEFAULT 0, active TINYINT DEFAULT 1)$tail",
    "CREATE TABLE IF NOT EXISTS services(id $ai, site VARCHAR(10), svc VARCHAR(10), day VARCHAR(10), closed_at VARCHAR(19) NULL, closed_by VARCHAR(200) NULL, created_at VARCHAR(19), alerted TINYINT DEFAULT 0, reviewed TINYINT DEFAULT 0, UNIQUE(site,svc,day))$tail",
    "CREATE TABLE IF NOT EXISTS checks(id $ai, service_id INT, task_id INT, task_title VARCHAR(200), user_id INT, user_name VARCHAR(100), done_at VARCHAR(19), photo VARCHAR(100) NULL, UNIQUE(service_id,task_id))$tail",
    "CREATE TABLE IF NOT EXISTS equips(id $ai, site VARCHAR(10), name VARCHAR(100), tmin REAL, tmax REAL, pos INT DEFAULT 0, active TINYINT DEFAULT 1)$tail",
    "CREATE TABLE IF NOT EXISTS temps(id $ai, site VARCHAR(10), equip_id INT, equip_name VARCHAR(100), val REAL, tmin REAL, tmax REAL, ok TINYINT, action VARCHAR(200) NULL, user_id INT, user_name VARCHAR(100), photo VARCHAR(100) NULL, created_at VARCHAR(19), day VARCHAR(10))$tail",
    "CREATE TABLE IF NOT EXISTS alerts(id $ai, kind VARCHAR(20), site VARCHAR(10), msg TEXT, created_at VARCHAR(19), acked_at VARCHAR(19) NULL)$tail",
    "CREATE TABLE IF NOT EXISTS settings(k VARCHAR(50) PRIMARY KEY, v TEXT)$tail",
    "CREATE TABLE IF NOT EXISTS push_subs(id $ai, user_id INT, h CHAR(40) UNIQUE, endpoint TEXT, created_at VARCHAR(19))$tail",
    "CREATE TABLE IF NOT EXISTS attempts(id $ai, ip VARCHAR(45), at_ts INT)$tail",
  ];
  foreach ($t as $sql) db()->exec($sql);
  if (!row('SELECT id FROM tasks LIMIT 1')) {
    foreach (['400', 'ldb'] as $site) {
      $soir = [['Nettoyer le plan de travail', 0], ['Laver les bacs à garniture', 0], ['Nettoyer le four à pizza', 1], ['Laver le sol de la cuisine', 0], ['Sortir les poubelles', 0]];
      foreach ($soir as $i => $t) q('INSERT INTO tasks(site,service,title,photo_req,pos) VALUES(?,?,?,?,?)', [$site, 'soir', $t[0], $t[1], $i]);
      foreach ([['Nettoyer le plan de travail', 0], ['Vider les bacs à garniture', 0], ['Laver le sol de la cuisine', 0]] as $i => $t)
        q('INSERT INTO tasks(site,service,title,photo_req,pos) VALUES(?,?,?,?,?)', [$site, 'midi', $t[0], $t[1], $i]);
      foreach ([['Frigo cuisine', 0, 4], ['Congélateur', -25, -18], ['Chambre froide', 0, 4]] as $i => $e)
        q('INSERT INTO equips(site,name,tmin,tmax,pos) VALUES(?,?,?,?,?)', [$site, $e[0], $e[1], $e[2], $i]);
    }
  }
}

// ---------- mise à jour depuis GitHub (bouton dans Réglages) ----------
const UPDATE_REPO = 'pizzamudio/equipe';
const UPDATE_SKIP = '~^(config\.php|install\.php|reset\.php|data/|\.git|README|.*\.md$)~i';

function run_update(): array {
  $zipf = tempnam(sys_get_temp_dir(), 'upd');
  $ch = curl_init('https://codeload.github.com/' . UPDATE_REPO . '/zip/refs/heads/main');
  $fh = fopen($zipf, 'w');
  curl_setopt_array($ch, [CURLOPT_FILE => $fh, CURLOPT_FOLLOWLOCATION => true, CURLOPT_TIMEOUT => 60, CURLOPT_USERAGENT => 'equipe-updater']);
  curl_exec($ch); $code = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch); fclose($fh);
  if ($code !== 200) { @unlink($zipf); return ['ok' => false, 'error' => "Téléchargement impossible (code $code)."]; }
  $r = apply_zip($zipf); @unlink($zipf); return $r;
}
function gh_sha(): string { // numéro de la dernière version publiée sur GitHub
  $ch = curl_init('https://api.github.com/repos/' . UPDATE_REPO . '/commits/main');
  curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_USERAGENT => 'equipe-updater', CURLOPT_HTTPHEADER => ['Accept: application/vnd.github.sha']]);
  $sha = trim((string)curl_exec($ch)); $hc = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
  if ($hc === 200 && preg_match('/^[0-9a-f]{40}$/', $sha)) return $sha;
  // l'API de GitHub limite les appels par adresse (hébergement partagé) : on lit alors la liste des branches du dépôt, sans limite
  $ch = curl_init('https://github.com/' . UPDATE_REPO . '.git/info/refs?service=git-upload-pack');
  curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15, CURLOPT_USERAGENT => 'git/2.40', CURLOPT_FOLLOWLOCATION => true]);
  $b = (string)curl_exec($ch); $hc = curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
  return ($hc === 200 && preg_match('/([0-9a-f]{40}) refs\/heads\/main\b/', $b, $m)) ? $m[1] : '';
}
function rollback_last(): array { // remet les fichiers tels qu'ils étaient avant la dernière mise à jour
  $dirs = glob(DATA_DIR . '/backup/*', GLOB_ONLYDIR) ?: []; sort($dirs);
  $bk = end($dirs);
  if (!$bk) return ['ok' => false, 'error' => 'Aucune sauvegarde à restaurer.'];
  $back = []; $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($bk, FilesystemIterator::SKIP_DOTS));
  foreach ($it as $f) { if ($f->isFile()) $back[substr($f->getPathname(), strlen($bk) + 1)] = $f->getPathname(); }
  if (!$back) return ['ok' => false, 'error' => 'La dernière sauvegarde est vide.'];
  foreach ($back as $rel => $src) { if (strpos($rel, '..') !== false) continue; $dst = __DIR__ . '/' . $rel; @mkdir(dirname($dst), 0775, true); if (!@copy($src, $dst . '.new') || !rename($dst . '.new', $dst)) return ['ok' => false, 'error' => "Restauration impossible : $rel"]; }
  @rename($bk, $bk . '-restaure'); // une sauvegarde ne sert qu'une fois
  $sha = gh_sha(); if ($sha) set_setting('skip_sha', $sha); // la version fautive ne sera pas réinstallée toute seule : seulement la prochaine
  set_setting('last_update', now() . ' (retour en arrière)');
  return ['ok' => true, 'restored' => array_keys($back)];
}
function apply_zip(string $zipf): array {
  if (!class_exists('ZipArchive')) return ['ok' => false, 'error' => 'ZipArchive indisponible sur ce serveur.'];
  $z = new ZipArchive();
  if ($z->open($zipf) !== true) return ['ok' => false, 'error' => 'Fichier .zip illisible.'];
  $files = [];
  for ($i = 0; $i < $z->numFiles; $i++) {
    $n = $z->getNameIndex($i);
    $rel = preg_replace('~^[^/]+/~', '', $n);
    if ($rel === '' || substr($n, -1) === '/' || strpos($rel, '..') !== false || $rel[0] === '/' || preg_match(UPDATE_SKIP, $rel)) continue;
    $files[$rel] = $z->getFromIndex($i);
  }
  $z->close();
  if (!$files) return ['ok' => false, 'error' => 'Le zip ne contient aucun fichier utile.'];
  foreach ($files as $rel => $src) { // contrôle de syntaxe avant d'écrire quoi que ce soit
    if (substr($rel, -4) === '.php') {
      try { token_get_all($src, TOKEN_PARSE); } catch (Throwable $e) { return ['ok' => false, 'error' => "Erreur de code dans $rel, mise à jour annulée."]; }
    }
  }
  $bk = DATA_DIR . '/backup/' . date('Ymd-His');
  $changed = [];
  foreach ($files as $rel => $src) {
    $dst = __DIR__ . '/' . $rel;
    if (is_file($dst) && md5_file($dst) === md5($src)) continue;
    if (is_file($dst)) { @mkdir($bk . '/' . dirname($rel), 0775, true); @copy($dst, $bk . '/' . $rel); }
    @mkdir(dirname($dst), 0775, true);
    if (file_put_contents($dst . '.new', $src) === false || !rename($dst . '.new', $dst)) return ['ok' => false, 'error' => "Écriture impossible : $rel"];
    $changed[] = $rel;
  }
  set_setting('last_update', now());
  return ['ok' => true, 'changed' => $changed];
}

// ---------- livraisons (réception des marchandises) ----------
const RECEP_KINDS = ['frais' => ['Frais', null, 4.0], 'surgele' => ['Surgelé', null, -15.0], 'sec' => ['Sec (sans température)', null, null]];
const RECEP_ACTIONS = ['Marchandise refusée', 'Acceptée avec réserve, gérant prévenu', 'Mise de côté en attendant le gérant', 'Autre action'];
function ensure_recep(): void {
  static $done = false; if ($done) return; $done = true;
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  db()->exec("CREATE TABLE IF NOT EXISTS receptions(id $ai, site VARCHAR(10), day VARCHAR(10), supplier VARCHAR(100), kind VARCHAR(10), temp REAL NULL, ok TINYINT, action VARCHAR(200) NULL, user_id INT, user_name VARCHAR(100), photo VARCHAR(100) NULL, created_at VARCHAR(19))$tail");
  if (!$sqlite && !setting('recep_photo_text')) { try { db()->exec('ALTER TABLE receptions MODIFY photo TEXT NULL'); set_setting('recep_photo_text', '1'); } catch (Throwable $e) {} }
}

function ensure_notes(): void { // dossier personnel de chaque employé : avertissements, notes, rappels (visibles du seul gérant)
  static $done = false; if ($done) return; $done = true;
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY'; $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  try { db()->exec("CREATE TABLE IF NOT EXISTS staff_notes(id $ai, user_id INT, kind VARCHAR(20), title VARCHAR(200), body TEXT NULL, photos TEXT NULL, remind_on VARCHAR(10) NULL, reminded TINYINT DEFAULT 0, hidden TINYINT DEFAULT 0, created_at VARCHAR(19))$tail"); } catch (Throwable $e) {}
}
function ensure_planning(): void {
  static $done = false; if ($done) return; $done = true;
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  db()->exec("CREATE TABLE IF NOT EXISTS shifts(id $ai, site VARCHAR(10), day VARCHAR(10), t_from VARCHAR(5), t_to VARCHAR(5), user_id INT NULL, name VARCHAR(100), note VARCHAR(200) NULL, created_by VARCHAR(100), created_at VARCHAR(19), changed_at VARCHAR(19) NULL)$tail");
  if (!setting('shifts_weekday')) { try { db()->exec("DELETE FROM shifts WHERE LENGTH(day)>1"); } catch (Throwable $e) {} set_setting('shifts_weekday', '1'); }
  if (!setting('shifts_changed_col')) { try { db()->exec('ALTER TABLE shifts ADD COLUMN changed_at VARCHAR(19) NULL'); } catch (Throwable $e) {} set_setting('shifts_changed_col', '1'); }
  // changements de planning programmés : « à partir du … » (l'ancien planning reste en place jusque-là ; rien n'est effacé, un changement annulé est seulement marqué)
  db()->exec("CREATE TABLE IF NOT EXISTS shift_pending(id $ai, from_date VARCHAR(10), action VARCHAR(10), shift_id INT NULL, payload TEXT, summary VARCHAR(250), quiet TINYINT DEFAULT 0, by_name VARCHAR(100), created_at VARCHAR(19), applied_at VARCHAR(19) NULL, cancelled_at VARCHAR(19) NULL)$tail");
  shifts_apply_due();
}
function shifts_apply_due(): void { // applique les changements dont la date est arrivée (appelé à chaque accès au planning et par le cron)
  try {
    foreach (rows('SELECT * FROM shift_pending WHERE from_date<=? AND applied_at IS NULL AND cancelled_at IS NULL ORDER BY id', [today()]) as $c) {
      $p = json_decode((string)$c['payload'], true); if (!is_array($p)) { q('UPDATE shift_pending SET applied_at=? WHERE id=?', [now(), $c['id']]); continue; }
      $uid = (int)($p['user_id'] ?? 0) ?: null; $old = 0;
      if ($c['action'] === 'del') {
        $o = row('SELECT user_id FROM shifts WHERE id=?', [(int)$c['shift_id']]); $old = (int)($o['user_id'] ?? 0);
        q('DELETE FROM shifts WHERE id=?', [(int)$c['shift_id']]);
      } else {
        $sid = (int)$c['shift_id']; $o = $sid ? row('SELECT user_id FROM shifts WHERE id=?', [$sid]) : null; $old = (int)($o['user_id'] ?? 0);
        if ($o) q('UPDATE shifts SET site=?,day=?,t_from=?,t_to=?,user_id=?,name=?,note=?,changed_at=? WHERE id=?', [$p['site'], $p['day'], $p['from'], $p['to'], $uid, $p['name'], $p['note'] ?? null, now(), $sid]);
        else q('INSERT INTO shifts(site,day,t_from,t_to,user_id,name,note,created_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)', [$p['site'], $p['day'], $p['from'], $p['to'], $uid, $p['name'], $p['note'] ?? null, $c['by_name'], now()]);
      }
      q('UPDATE shift_pending SET applied_at=? WHERE id=?', [now(), $c['id']]);
      if (empty($c['quiet'])) { if ($uid) notify_planning((int)$uid); if ($old && $old !== (int)$uid) notify_planning($old); }
    }
  } catch (Throwable $e) {}
}
function week_monday(?string $d): string {
  $t = ($d && preg_match('~^\d{4}-\d{2}-\d{2}$~', $d)) ? strtotime($d . ' 12:00:00') : false;
  if (!$t) $t = time();
  return date('Y-m-d', $t - ((int)date('N', $t) - 1) * 86400);
}

const OIL_ACTIONS = ['change' => 'Huile changée et friteuse nettoyée', 'friteuse' => 'Friteuse nettoyée'];
function ensure_oil(): void {
  static $done = false; if ($done) return; $done = true;
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  db()->exec("CREATE TABLE IF NOT EXISTS oil_log(id $ai, site VARCHAR(10), day VARCHAR(10), kind VARCHAR(10), user_id INT, user_name VARCHAR(100), photo VARCHAR(100) NULL, created_at VARCHAR(19))$tail");
}

function ensure_review_cols(): void {
  static $done = false; if ($done) return; $done = true;
  foreach (['reviewed_by VARCHAR(100) NULL', 'reviewed_at VARCHAR(19) NULL'] as $c) { try { db()->exec("ALTER TABLE services ADD COLUMN $c"); } catch (Throwable $e) {} }
}

// ---------- sécurité : en-têtes + journal de connexions ----------
if (PHP_SAPI !== 'cli' && !headers_sent()) {
  header('X-Content-Type-Options: nosniff'); header('X-Frame-Options: DENY'); header('Referrer-Policy: strict-origin-when-cross-origin');
  header("Content-Security-Policy: frame-ancestors 'none'"); header('Permissions-Policy: geolocation=(), microphone=(), payment=()');
  if (!empty($_SERVER['HTTPS'])) header('Strict-Transport-Security: max-age=31536000');
}
function ensure_security(): void {
  static $d = false; if ($d) return; $d = true;
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  db()->exec("CREATE TABLE IF NOT EXISTS login_log(id $ai, email VARCHAR(190), ip VARCHAR(45), ok TINYINT, note VARCHAR(40) NULL, ua VARCHAR(160) NULL, at VARCHAR(19))$tail");
  if (!setting('attempts_email_col')) { try { db()->exec('ALTER TABLE attempts ADD COLUMN email VARCHAR(190) NULL'); } catch (Throwable $e) {} set_setting('attempts_email_col', '1'); }
}
function log_login(string $email, bool $ok, string $note = ''): void {
  try { ensure_security(); q('INSERT INTO login_log(email,ip,ok,note,ua,at) VALUES(?,?,?,?,?,?)', [mb_substr($email, 0, 190), $_SERVER['REMOTE_ADDR'] ?? '', $ok ? 1 : 0, $note ?: null, mb_substr($_SERVER['HTTP_USER_AGENT'] ?? '', 0, 160), now()]); } catch (Throwable $e) {}
}

// ---------- sauvegarde complète (gérant uniquement) : base de données + fichiers de l'appli + photos + réglages ----------
function build_backup(): string {
  @set_time_limit(300); @ini_set('memory_limit', '512M');
  if (!class_exists('ZipArchive')) throw new RuntimeException('ZipArchive indisponible sur ce serveur.');
  $pdo = db(); $sqlite = $pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $tmp = tempnam(sys_get_temp_dir(), 'bk'); $sqlf = $tmp . '.sql'; $fh = fopen($sqlf, 'w');
  fwrite($fh, "-- Sauvegarde Pizza Mudio du " . date('Y-m-d H:i:s') . "\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS=0;\n\n");
  $tables = $sqlite ? array_column($pdo->query("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'")->fetchAll(PDO::FETCH_ASSOC), 'name') : array_map(fn($r) => array_values($r)[0], $pdo->query('SHOW TABLES')->fetchAll(PDO::FETCH_ASSOC));
  foreach ($tables as $t) {
    $q = '`' . str_replace('`', '', $t) . '`';
    $create = $sqlite ? $pdo->query("SELECT sql FROM sqlite_master WHERE name=" . $pdo->quote($t))->fetchColumn() : (array_values($pdo->query("SHOW CREATE TABLE $q")->fetch(PDO::FETCH_ASSOC))[1] ?? '');
    fwrite($fh, "DROP TABLE IF EXISTS $q;\n" . $create . ";\n");
    $st = $pdo->query("SELECT * FROM $q"); $batch = [];
    $flush = function () use (&$batch, $fh, $q) { if ($batch) { fwrite($fh, "INSERT INTO $q VALUES\n" . implode(",\n", $batch) . ";\n"); $batch = []; } };
    while ($r = $st->fetch(PDO::FETCH_NUM)) {
      $batch[] = '(' . implode(',', array_map(fn($v) => $v === null ? 'NULL' : $pdo->quote((string)$v), $r)) . ')';
      if (count($batch) >= 200) $flush();
    }
    $flush(); fwrite($fh, "\n");
  }
  fwrite($fh, "SET FOREIGN_KEY_CHECKS=1;\n"); fclose($fh);
  $zf = $tmp . '.zip'; $z = new ZipArchive();
  if ($z->open($zf, ZipArchive::CREATE | ZipArchive::OVERWRITE) !== true) throw new RuntimeException('Impossible de créer le fichier de sauvegarde.');
  $z->addFile($sqlf, 'base-de-donnees.sql');
  $readme = "SAUVEGARDE COMPLÈTE PIZZA MUDIO — " . date('d/m/Y H:i') . "\n\n"
    . "CONTENU\n- base-de-donnees.sql : toute la base (employés, tâches, services, relevés, alertes, réglages…)\n- site/ : tous les fichiers de l'application (dont data/photos et data/config.local.php)\n\n"
    . "⚠ CE FICHIER CONTIENT DES SECRETS (mot de passe de la base, clés, mot de passe e-mail). Garde-le privé, ne l'envoie à personne.\n\n"
    . "POUR HÉBERGER AILLEURS (PHP 8 + MySQL, extensions pdo_mysql, gd, zip, curl)\n"
    . "1. Crée une base MySQL vide chez le nouvel hébergeur, puis importe base-de-donnees.sql (phpMyAdmin > Importer).\n"
    . "2. Envoie tout le contenu du dossier site/ à la racine du nouveau site (FTP).\n"
    . "3. Ouvre data/config.local.php et mets les nouveaux accès de base de données (DB_DSN, DB_USER, DB_PASS) et la nouvelle adresse (BASE_URL).\n"
    . "4. Donne les droits d'écriture au dossier data/ (755 ou 775).\n"
    . "5. Remets une tâche planifiée (cron-job.org) qui appelle toutes les 5 minutes : BASE_URL/cron.php?key=VOTRE_CRON_KEY (la clé est dans data/config.local.php).\n"
    . "6. Mets le nom de domaine en HTTPS. Si l'adresse change, les employés devront se reconnecter et réactiver les notifications.\n";
  $z->addFromString('LISEZ-MOI.txt', $readme);
  $root = realpath(__DIR__); $dd = realpath(DATA_DIR) ?: '';
  $it = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($root, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::LEAVES_ONLY);
  foreach ($it as $f) {
    if (!$f->isFile()) continue; $path = $f->getPathname(); $rel = substr($path, strlen($root) + 1);
    if (strpos($rel, '.git' . DIRECTORY_SEPARATOR) === 0 || strpos($rel, 'data' . DIRECTORY_SEPARATOR . 'sessions') === 0 || strpos($rel, 'data' . DIRECTORY_SEPARATOR . 'backup') === 0) continue;
    $z->addFile($path, 'site/' . str_replace(DIRECTORY_SEPARATOR, '/', $rel));
  }
  if ($dd && strpos($dd, $root) !== 0 && is_dir($dd)) { // dossier de données hors du site
    $it2 = new RecursiveIteratorIterator(new RecursiveDirectoryIterator($dd, FilesystemIterator::SKIP_DOTS), RecursiveIteratorIterator::LEAVES_ONLY);
    foreach ($it2 as $f) { if (!$f->isFile()) continue; $rel = substr($f->getPathname(), strlen($dd) + 1); if (strpos($rel, 'sessions') === 0 || strpos($rel, 'backup') === 0) continue; $z->addFile($f->getPathname(), 'site/data/' . str_replace(DIRECTORY_SEPARATOR, '/', $rel)); }
  }
  $z->close(); @unlink($sqlf); @unlink($tmp);
  return $zf;
}

// ---------- assistant IA (gérant + responsables) : répond à des questions à partir des données de l'appli ----------
function gemini_text_g(string $prompt, int $max = 1200, float $temp = 0.2): array { // [texte|null, erreur]
  $key = setting('gemini_key', ''); if ($key === '' || !function_exists('curl_init')) return [null, 'L\'IA n\'est pas activée (clé Gemini manquante dans Réglages).'];
  $body = json_encode(['contents' => [['role' => 'user', 'parts' => [['text' => $prompt]]]], 'generationConfig' => ['temperature' => $temp, 'maxOutputTokens' => $max]]);
  $models = array_filter([setting('gemini_model', '')]) ?: array_slice(gemini_models($key), 0, 3); $err = 'aucun modèle disponible';
  foreach ($models as $model) {
    $urls = ['https://generativelanguage.googleapis.com/v1beta/models/' . $model . ':generateContent'];
    if (strncmp($key, 'AQ.', 3) === 0) $urls[] = 'https://aiplatform.googleapis.com/v1/publishers/google/models/' . $model . ':generateContent';
    foreach ($urls as $url) {
      $ch = curl_init($url);
      curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 40, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'x-goog-api-key: ' . $key]]);
      $res = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch); $j = json_decode((string)$res, true);
      if ($code === 200 && isset($j['candidates'][0]['content']['parts'][0]['text'])) { set_setting('gemini_model', $model); return [trim((string)$j['candidates'][0]['content']['parts'][0]['text']), '']; }
      $err = 'HTTP ' . $code . (isset($j['error']['message']) ? ' : ' . mb_substr((string)$j['error']['message'], 0, 140) : '');
      if (in_array($code, [401, 403], true)) continue; break;
    }
  }
  return [null, 'L\'IA ne répond pas pour le moment (' . $err . ').'];
}
// ---------- Claude (Anthropic) en renfort : prend le relais quand Gemini échoue (ou seul, si Gemini n'a pas de clé) ----------
function claude_on(): bool { return setting('claude_key', '') !== '' && function_exists('curl_init'); }
function ai_on(): bool { return setting('gemini_key', '') !== '' || claude_on(); }
function claude_call(array $blocks, int $max = 1000, float $temp = 0.0, int $timeout = 60): array { // [texte|null, erreur]
  if (!claude_on()) return [null, 'pas de clé Claude'];
  $model = setting('claude_model', '') ?: 'claude-haiku-5-5';
  $body = json_encode(['model' => $model, 'max_tokens' => $max, 'messages' => [['role' => 'user', 'content' => $blocks]]]);
  $err = '';
  for ($try = 0; $try < 2; $try++) {
    $ch = curl_init('https://api.anthropic.com/v1/messages');
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => $timeout, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'x-api-key: ' . setting('claude_key', ''), 'anthropic-version: 2023-06-01']]);
    $res = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch); $j = json_decode((string)$res, true);
    if ($code === 200 && isset($j['content'][0]['text'])) return [trim((string)$j['content'][0]['text']), ''];
    $err = 'Claude HTTP ' . $code . (isset($j['error']['message']) ? ' : ' . mb_substr((string)$j['error']['message'], 0, 140) : '');
    if ($try === 0 && in_array($code, [0, 429, 500, 502, 503, 529], true)) { sleep(3); continue; }
    break;
  }
  return [null, $err];
}
function claude_json(string $t): ?array { $a = strpos($t, '{'); $b = strrpos($t, '}'); if ($a === false || $b === false) return null; $r = json_decode(substr($t, $a, $b - $a + 1), true); return is_array($r) ? $r : null; }
function claude_file_blocks(array $files): array { // [['path'=>..., 'mime'=>...]] → blocs image / PDF
  $o = [];
  foreach (array_slice($files, 0, 5) as $f) { $b = @file_get_contents($f['path']); if ($b === false) continue;
    $o[] = $f['mime'] === 'application/pdf' ? ['type' => 'document', 'source' => ['type' => 'base64', 'media_type' => 'application/pdf', 'data' => base64_encode($b)]] : ['type' => 'image', 'source' => ['type' => 'base64', 'media_type' => $f['mime'], 'data' => base64_encode($b)]]; }
  return $o;
}
// Suivi des pannes de Gemini : si ça arrive trop souvent, le propriétaire est prévenu qu'il pourrait ajouter Claude en renfort
function ai_track(bool $ok): void {
  try { $d = json_decode((string)setting('ai_stat', ''), true); if (!is_array($d) || ($d['day'] ?? '') !== today()) $d = ['day' => today(), 'ok' => 0, 'ko' => 0, 'alerted' => 0];
    $d[$ok ? 'ok' : 'ko']++; set_setting('ai_stat', json_encode($d)); } catch (Throwable $e) {}
}
function ai_check_alert(): void {
  if (claude_on() || setting('gemini_key', '') === '') return;
  $d = json_decode((string)setting('ai_stat', ''), true); if (!is_array($d) || ($d['day'] ?? '') !== today() || !empty($d['alerted'])) return;
  $tot = (int)$d['ok'] + (int)$d['ko']; if ((int)$d['ko'] < 5 || $tot === 0 || (int)$d['ko'] / $tot < 0.3) return;
  $d['alerted'] = 1; set_setting('ai_stat', json_encode($d));
  push_roles(['admin'], '🤖 L\'IA a beaucoup raté aujourd\'hui', (int)$d['ko'] . ' échecs sur ' . $tot . ' demandes (Gemini). Il serait peut-être temps d\'ajouter Claude en renfort : Réglages → « Claude en renfort ».', '/admin.html', 'ai_fail');
}
function gemini_ask(string $prompt, ?string $jpegPath = null): array { // Gemini d'abord, Claude en renfort
  $r = setting('gemini_key', '') !== '' ? gemini_ask_g($prompt, $jpegPath) : [null, '', 'pas de clé'];
  if (setting('gemini_key', '') !== '' && $r[2] !== 'photo illisible') ai_track($r[0] !== null);
  if ($r[0] !== null || !claude_on()) return $r;
  $bl = $jpegPath ? claude_file_blocks([['path' => $jpegPath, 'mime' => 'image/jpeg']]) : []; $bl[] = ['type' => 'text', 'text' => $prompt];
  [$t, $e] = claude_call($bl, 600, 0.0, 30); $j = $t ? claude_json($t) : null;
  if (!$j || !array_key_exists('ok', $j)) return [null, '', $r[2] . ($r[2] ? ' / ' : '') . ($e ?: 'réponse Claude inattendue')];
  $GLOBALS['gemini_tip'] = mb_substr(trim((string)($j['tip'] ?? '')), 0, 110); return [(bool)$j['ok'], mb_substr((string)($j['why'] ?? ''), 0, 160), ''];
}
function gemini_text(string $prompt, int $max = 1200, float $temp = 0.2): array { // Gemini d'abord, Claude en renfort
  $r = setting('gemini_key', '') !== '' ? gemini_text_g($prompt, $max, $temp) : [null, 'pas de clé'];
  if (setting('gemini_key', '') !== '') ai_track($r[0] !== null);
  if ($r[0] !== null || !claude_on()) return $r[0] === null && setting('gemini_key', '') === '' ? [null, 'L\'IA n\'est pas activée (clé manquante dans Réglages).'] : $r;
  [$t, $e] = claude_call([['type' => 'text', 'text' => $prompt]], $max, min(1.0, $temp), 40);
  return $t !== null ? [$t, ''] : [null, 'L\'IA ne répond pas pour le moment (' . $e . ').'];
}
function assistant_context(bool $admin): string {
  ensure_ai_cols(); ensure_assign(); ensure_planning(); ensure_recep();
  $since = $admin ? date('Y-m-d H:i:s', strtotime('-30 days')) : date('Y-m-d H:i:s', strtotime('-24 hours'));
  $days = $admin ? '30 derniers jours' : '24 dernières heures';
  $o = "PÉRIODE DES DONNÉES : $days (jusqu'à maintenant : " . date('d/m/Y H:i') . ", heure de La Réunion).\n";
  $o .= "\nTÂCHES FAITES (jour | pizzeria | service | personne | tâche | heure | photo | note IA) :\n";
  foreach (rows('SELECT v.day,v.site,v.svc,c.user_name,c.task_title,c.done_at,c.photo,c.ai_note FROM checks c JOIN services v ON v.id=c.service_id WHERE c.done_at>=? ORDER BY c.done_at DESC LIMIT 1500', [$since]) as $r)
    $o .= $r['day'] . ' | ' . $r['site'] . ' | ' . $r['svc'] . ' | ' . $r['user_name'] . ' | ' . $r['task_title'] . ' | ' . substr((string)$r['done_at'], 11, 5) . ' | ' . ($r['photo'] ? 'photo' : 'sans photo') . ($r['ai_note'] ? ' | IA : ' . $r['ai_note'] : '') . "\n";
  $o .= "\nRELEVÉS DE TEMPÉRATURE (jour heure | pizzeria | appareil | valeur | conforme | personne) :\n";
  foreach (rows('SELECT created_at,site,equip_name,val,ok,action,user_name FROM temps WHERE created_at>=? ORDER BY created_at DESC LIMIT 600', [$since]) as $r)
    $o .= substr((string)$r['created_at'], 0, 16) . ' | ' . $r['site'] . ' | ' . $r['equip_name'] . ' | ' . $r['val'] . '°C | ' . ($r['ok'] ? 'ok' : 'HORS LIMITES' . ($r['action'] ? ' (' . $r['action'] . ')' : '')) . ' | ' . $r['user_name'] . "\n";
  $o .= "\nPRÉSENCES (jour | pizzeria | service | personne | heure de connexion) :\n";
  foreach (rows('SELECT v.day,v.site,v.svc,u.name,p.at FROM svc_presence p JOIN services v ON v.id=p.service_id JOIN users u ON u.id=p.user_id WHERE p.at>=? ORDER BY p.at DESC LIMIT 600', [$since]) as $r)
    $o .= $r['day'] . ' | ' . $r['site'] . ' | ' . $r['svc'] . ' | ' . $r['name'] . ' | ' . substr((string)$r['at'], 11, 5) . "\n";
  $o .= "\nLIVRAISONS (jour | pizzeria | fournisseur | type | température | conforme | personne) :\n";
  foreach (rows('SELECT day,site,supplier,kind,temp,ok,user_name FROM receptions WHERE created_at>=? ORDER BY created_at DESC LIMIT 200', [$since]) as $r)
    $o .= $r['day'] . ' | ' . $r['site'] . ' | ' . $r['supplier'] . ' | ' . $r['kind'] . ' | ' . ($r['temp'] ?? '-') . ' | ' . ($r['ok'] ? 'ok' : 'NON CONFORME') . ' | ' . $r['user_name'] . "\n";
  if ($admin) {
    $o .= "\nALERTES (date | type | pizzeria | message | confirmée) :\n";
    foreach (rows('SELECT created_at,kind,site,msg,acked_at FROM alerts WHERE created_at>=? ORDER BY id DESC LIMIT 100', [$since]) as $r)
      $o .= substr((string)$r['created_at'], 0, 16) . ' | ' . $r['kind'] . ' | ' . $r['site'] . ' | ' . $r['msg'] . ' | ' . ($r['acked_at'] ? 'oui' : 'non') . "\n";
  }
  $o .= "\nPLANNING HABITUEL (jour de la semaine 1=lundi…6=samedi | pizzeria | de | à | personne | note) :\n";
  foreach (rows('SELECT day,site,t_from,t_to,name,note FROM shifts ORDER BY day,site,t_from') as $r)
    $o .= $r['day'] . ' | ' . $r['site'] . ' | ' . $r['t_from'] . ' | ' . $r['t_to'] . ' | ' . $r['name'] . ($r['note'] ? ' | ' . $r['note'] : '') . "\n";
  return $o;
}

// Détente : blagues et quiz créés par l'IA (gardés en cache pour ne pas multiplier les appels)
function ai_json_array(string $prompt, int $max = 3500): ?array {
  [$tx] = gemini_text($prompt, $max, 1.0); if (!$tx) return null;
  $tx = trim(preg_replace('~^```(?:json)?\s*|\s*```$~i', '', trim($tx))); $j = json_decode($tx, true);
  if (!is_array($j) && preg_match('~\[.*\]~s', $tx, $m)) $j = json_decode($m[0], true);
  return is_array($j) ? $j : null;
}
function fun_jokes_get(): array {
  $k = 'jokes_' . date('Y-m-d'); $c = json_decode(setting($k, ''), true); if (is_array($c) && $c) return $c;
  $o = []; $j = ai_json_array("Écris 12 blagues françaises courtes, très drôles et gentilles, tout public, sur des sujets variés (cuisine, pizza, animaux, travail, école, vie de tous les jours). Pas d'humour noir, rien de vulgaire ni de méchant. Chaque blague fait 1 à 2 phrases. Réponds UNIQUEMENT avec un tableau JSON de 12 chaînes de caractères, sans texte autour.");
  foreach ((array)$j as $x) if (is_string($x) && mb_strlen(trim($x)) >= 15 && mb_strlen($x) <= 260) $o[] = trim($x);
  if (count($o) >= 4) set_setting($k, json_encode($o, JSON_UNESCAPED_UNICODE)); else $o = [];
  return $o;
}
function fun_quiz_get(): array {
  $k = 'quiz_' . date('Y-m-d') . '_' . intdiv((int)date('G'), 3); $c = json_decode(setting($k, ''), true); if (is_array($c) && $c) return $c;
  $o = []; $j = ai_json_array("Invente 14 questions de culture générale en français pour une équipe de pizzeria à La Réunion : sujets variés (géographie, animaux, sciences, cuisine, sport, histoire, La Réunion, cinéma). Niveau facile à moyen, tout public, ton léger, pas de sujet triste ni macabre. Pour chaque question donne UNE bonne réponse et DEUX fausses réponses plausibles, courtes. Réponds UNIQUEMENT avec un tableau JSON d'objets de la forme {\"q\":\"question\",\"ok\":\"bonne réponse\",\"ko1\":\"fausse 1\",\"ko2\":\"fausse 2\"}, sans texte autour.", 4500);
  foreach ((array)$j as $x) if (is_array($x) && !empty($x['q']) && !empty($x['ok']) && !empty($x['ko1']) && !empty($x['ko2'])) $o[] = [mb_substr((string)$x['q'], 0, 200), mb_substr((string)$x['ok'], 0, 80), mb_substr((string)$x['ko1'], 0, 80), mb_substr((string)$x['ko2'], 0, 80)];
  if (count($o) >= 6) set_setting($k, json_encode($o, JSON_UNESCAPED_UNICODE)); else $o = [];
  return $o;
}
require_once __DIR__ . '/prices.php';
