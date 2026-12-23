<?php
// À appeler toutes les 15 minutes : tâche planifiée OVH ou https://equipe.pizzamudio.re/cron.php?key=CODE
require __DIR__ . '/lib.php';
if (PHP_SAPI !== 'cli' && !hash_equals(CRON_KEY, $_GET['key'] ?? '')) { http_response_code(403); exit('Accès refusé.'); }
global $SITES;
try { ensure_planning(); } catch (Throwable $e) {} // applique les changements de planning programmés dont la date est arrivée
$out = [];
$closedToday = (bool)closure_on(today()); $dN = $closedToday ? '0' : (string)date('N'); // jour de fermeture exceptionnelle : aucune alerte
$dow = (string)date('w'); $h = $closedToday ? [] : (hours()[$dow] ?? []);
// Services non clôturés après l'heure limite (seulement les jours/plages d'ouverture)
foreach (['midi' => 'deadline_midi', 'soir' => 'deadline_soir'] as $svc => $k) {
  $deadline = setting($k, $svc === 'midi' ? '14:45' : '23:15');
  if (time() < hm_ts($deadline)) continue;
  // le service doit avoir une plage d'ouverture ce jour-là
  $open = false;
  foreach ($h as $w) { $mid = (hm_ts($w[0]) + hm_ts($w[1])) / 2; if (($svc === 'midi') === ((int)date('G', (int)$mid) < 16)) $open = true; }
  if (!$open) continue;
  foreach ($SITES as $code => $s) {
    $sv = service_row($code, $svc, false);
    if ($sv && ($sv['closed_at'] || $sv['alerted'])) continue;
    if (!$sv) { // personne n'a rien coché
      q('INSERT INTO services(site,svc,day,created_at,alerted) VALUES(?,?,?,?,1)', [$code, $svc, today(), now()]);
    } else q('UPDATE services SET alerted=1 WHERE id=?', [$sv['id']]);
    new_alert('service', $code, "Service du $svc non clôturé à $deadline.");
    $out[] = "alerte $code $svc";
  }
}
// Rappel « relevés de températures à faire » à chaque passage pendant la plage d'ouverture, tant que des relevés manquent
foreach ($h as $w) {
  $start = hm_ts($w[0]); $end = hm_ts($w[1]); $now = time();
  if ($now < $start || $now > $end) continue;
  $svc = (int)date('G', (int)(($start + $end) / 2)) < 16 ? 'midi' : 'soir';
  foreach ($SITES as $code => $s) {
    $sv = service_row($code, $svc, false);
    if ($sv && $sv['closed_at']) continue;
    $miss = missing_temps($code, $svc);
    $key = "tr_{$code}_{$svc}_" . date('Y-m-d-H');
    $kst = "st_{$code}_{$svc}_" . date('Y-m-d');
    if (!setting($kst)) { // premier passage dans la plage : rappel de début de service
      set_setting($kst, '1'); set_setting($key, '1');
      push_flagged($s['name'] . ' · début de service', 'Le service commence : pense aux relevés de températures' . ($miss ? ' (' . implode(', ', $miss) . ')' : '') . '.', '/');
      $out[] = "rappel debut $code $svc"; continue;
    }
    if (!$miss || setting($key)) continue;
    set_setting($key, '1');
    push_flagged($s['name'] . ' · relevés de températures', 'Pense aux relevés avant la fin du service : ' . implode(', ', $miss) . '.', '/');
    $out[] = "rappel temperatures $code $svc";
  }
}
// Alerte « relevés de températures non faits » : UNIQUEMENT en fin de service (fin de la plage d'ouverture, jusqu'à 90 min après) et seulement si, à ce moment-là, ils manquent toujours (recalculés à l'instant)
foreach ($h as $w) {
  $end = hm_ts($w[1]); $now = time();
  if ($now < $end || $now > $end + 90 * 60) continue;
  $svc = (int)date('G', (int)((hm_ts($w[0]) + $end) / 2)) < 16 ? 'midi' : 'soir';
  foreach ($SITES as $code => $s) {
    $sv = service_row($code, $svc, false);
    if ($sv && $sv['closed_at']) continue; // service clôturé : les relevés étaient obligatoires, tout est fait
    $ka = "ta_{$code}_{$svc}_" . date('Y-m-d');
    if (setting($ka)) continue;
    $miss = missing_temps($code, $svc);
    if (!$miss) continue; // fait entre-temps : pas d'alerte
    set_setting($ka, '1');
    new_alert('temp', $code, 'Relevés de températures NON faits à la fin du service du ' . $svc . ' : ' . implode(', ', $miss) . '.');
    $out[] = "alerte temperatures $code $svc";
  }
}
// Début de service selon le planning : notification perso « choisis ta pizzeria »
try {
  ensure_planning(); ensure_assign();
  $tn = $dN;
  foreach (rows('SELECT s.*,u.active ua FROM shifts s JOIN users u ON u.id=s.user_id WHERE s.day=? AND s.user_id IS NOT NULL AND COALESCE(s.note,\'\')<>\'École\'', [$tn]) as $sh) {
    if (!(int)$sh['ua']) continue;
    $t0 = strtotime(today() . ' ' . $sh['t_from'] . ':00');
    if (time() < $t0 || time() > $t0 + 40 * 60) continue;
    $k = 'sp_' . $sh['id'] . '_' . today();
    if (setting($k)) continue;
    $svc = $sh['t_from'] < '16:00' ? 'midi' : 'soir';
    $svr = service_row((string)$sh['site'], $svc, false);
    if ($svr && row('SELECT id FROM svc_presence WHERE service_id=? AND user_id=?', [$svr['id'], $sh['user_id']])) { set_setting($k, '1'); continue; }
    set_setting($k, '1');
    $GLOBALS['tg_none'] = true; push_user((int)$sh['user_id'], '🍕 Ton service commence !', 'Ouvre l\'appli et choisis ta pizzeria (prévu : ' . ($SITES[$sh['site']]['name'] ?? $sh['site']) . ').', '/?pick=1'); $GLOBALS['tg_none'] = false;
    $out[] = 'début planning ' . $sh['name'];
  }
} catch (Throwable $e) {}
// rappels du dossier des employés (notes avec une date de rappel) : une notification au gérant le jour même
try { ensure_notes(); foreach (rows("SELECT n.id,n.title,n.kind,u.name FROM staff_notes n LEFT JOIN users u ON u.id=n.user_id WHERE n.hidden=0 AND n.reminded=0 AND n.remind_on IS NOT NULL AND n.remind_on<=?", [today()]) as $nr) { q('UPDATE staff_notes SET reminded=1 WHERE id=?', [$nr['id']]); push_admins('🔔 Rappel · ' . $nr['name'], $nr['title'], '/admin.html'); } } catch (Throwable $e) {}
// 2 h après le début du service : qui n'est pas connecté à sa pizzeria ? (gérant + responsables)
try {
  ensure_planning(); ensure_assign();
  $miss = [];
  foreach (rows('SELECT s.*,u.active ua FROM shifts s JOIN users u ON u.id=s.user_id WHERE s.day=? AND s.user_id IS NOT NULL AND COALESCE(s.note,\'\')<>\'École\' AND u.role=\'staff\'', [$dN]) as $sh) {
    if (!(int)$sh['ua']) continue;
    $t2 = strtotime(today() . ' ' . $sh['t_from'] . ':00') + 7200;
    if (time() < $t2 || time() > $t2 + 45 * 60) continue;
    $svc = $sh['t_from'] < '16:00' ? 'midi' : 'soir';
    if (row('SELECT p.id FROM svc_presence p JOIN services v ON v.id=p.service_id WHERE v.day=? AND v.svc=? AND p.user_id=?', [today(), $svc, $sh['user_id']])) continue; // connecté dans l'une ou l'autre pizzeria
    if (row('SELECT c.id FROM checks c JOIN services v ON v.id=c.service_id WHERE v.day=? AND v.svc=? AND c.user_id=?', [today(), $svc, $sh['user_id']])) continue; // elle a déjà fait des tâches (même si elle s'est déconnectée depuis) : elle était bien là
    if (row('SELECT t.id FROM svc_assign t JOIN services v ON v.id=t.service_id WHERE v.day=? AND v.svc=? AND t.user_id=?', [today(), $svc, $sh['user_id']])) continue; // elle a des tâches attribuées dans une pizzeria : elle s'est connectée
    if (in_array((int)$sh['user_id'], array_map('intval', explode(',', (string)setting('absent_' . today(), ''))), true)) continue; // en congé / absent ce jour-là
    $k = 'ab_' . $sh['id'] . '_' . today(); if (setting($k)) continue;
    set_setting($k, '1');
    $miss[] = explode(' ', $sh['name'])[0] . ' (' . ($SITES[$sh['site']]['name'] ?? $sh['site']) . ', prévu ' . $sh['t_from'] . ')';
  }
  if ($miss) {
    $txt = 'Pas connecté à sa pizzeria : ' . implode(' · ', $miss) . '.';
    push_admins('⚠️ Personne non connectée', $txt, '/');
    push_roles(['manager'], '⚠️ Personne non connectée', $txt, '/', 'latest_push_mgr');
    $out[] = 'absents: ' . implode(', ', $miss);
  }
} catch (Throwable $e) {}
// Purge des photos > PHOTO_DAYS jours
$limit = time() - (int)setting('photo_days', (string)PHOTO_DAYS) * 86400; $n = 0; // durée réglable (réglage « photo_days »)
foreach (glob(DATA_DIR . '/photos/*/*.jpg') ?: [] as $f) if (filemtime($f) < $limit) { @unlink($f); $n++; }
if ($n) {
  $old = date('Y-m-d H:i:s', $limit);
  q('UPDATE checks SET photo=NULL WHERE done_at<?', [$old]); q('UPDATE temps SET photo=NULL WHERE created_at<?', [$old]);
  try { ensure_ai_cols(); q('UPDATE photo_rv SET photo=NULL WHERE created_at<?', [$old]); } catch (Throwable $e) {}
  try { ensure_recep(); q('UPDATE receptions SET photo=NULL WHERE created_at<?', [$old]); } catch (Throwable $e) {}
  try { ensure_reports(); q('UPDATE reports SET photo=NULL WHERE created_at<?', [$old]); } catch (Throwable $e) {}
  try { ensure_oil(); q('UPDATE oil_log SET photo=NULL WHERE created_at<?', [$old]); } catch (Throwable $e) {}
}
// Nettoyage des tentatives de connexion
q('DELETE FROM attempts WHERE at_ts<?', [time() - 3600]);
// Alerte d'inactivité : une personne était au planning et, son créneau terminé, n'a toujours rien fait dans l'appli
try {
  ensure_planning(); ensure_oil(); ensure_recep(); ensure_finish();
  $tn = $dN;
  foreach (rows('SELECT s.* FROM shifts s JOIN users u ON u.id=s.user_id WHERE s.day=? AND s.user_id IS NOT NULL AND COALESCE(s.note,\'\')<>\'École\' AND u.role=\'staff\'', [$tn]) as $sh) { // employés seulement : plus d'alerte pour Jérôme (responsable)
    $t0 = strtotime(today() . ' ' . $sh['t_from'] . ':00'); $t1 = strtotime(today() . ' ' . $sh['t_to'] . ':00');
    $tmin = max($t1, strtotime(today() . ' 21:45:00')); // alerte d'inactivité : jamais avant 21h45
    if (time() < $tmin || time() > $tmin + 3 * 3600) continue;
    $ki = 'ia_' . $sh['id'] . '_' . today();
    if (setting($ki)) continue;
    $svI = $sh['t_from'] < '16:00' ? 'midi' : 'soir'; $svr = service_row((string)$sh['site'], $svI, false);
    $dl = hm_ts(setting($svI === 'midi' ? 'deadline_midi' : 'deadline_soir', $svI === 'midi' ? '14:45' : '23:15'));
    if ((!$svr || !$svr['closed_at']) && time() < $dl) continue; // on attend la fin du service (clôture ou heure limite) : certains valident leurs tâches à la toute fin
    $since = date('Y-m-d H:i:s', $t0 - 15 * 60); $uid = (int)$sh['user_id'];
    $act = row('SELECT 1 x FROM checks WHERE user_id=? AND done_at>=?', [$uid, $since]) || row('SELECT 1 x FROM temps WHERE user_id=? AND created_at>=?', [$uid, $since])
        || row('SELECT 1 x FROM service_done WHERE user_id=? AND done_at>=?', [$uid, $since]) || row('SELECT 1 x FROM receptions WHERE user_id=? AND created_at>=?', [$uid, $since])
        || row('SELECT 1 x FROM oil_log WHERE user_id=? AND created_at>=?', [$uid, $since]);
    if ($act) continue;
    set_setting($ki, '1');
    new_alert('inactif', (string)$sh['site'], $sh['name'] . ' était au planning (' . $sh['t_from'] . '-' . $sh['t_to'] . ') et n\'a rien fait dans l\'appli pendant son service (aucune tâche, relevé, livraison ni huile). Absent ou oubli ?', false);
    $out[] = 'inactif ' . $sh['name'];
  }
} catch (Throwable $e) {}
// Corvées périodiques : report si ratée, prévenance la veille à partir de 17h
try {
  ensure_chores(); $dueC = [];
  foreach (rows('SELECT * FROM chores WHERE active=1') as $c) {
    if (empty($c['grp']) && $c['next_day'] && $c['next_day'] < today() && $c['last_done'] !== $c['next_day']) { $c['next_day'] = !empty($c['weekday']) ? chore_weekday_next((int)$c['weekday']) : chore_pick(1, 7, $c['site'], (int)$c['id']); q('UPDATE chores SET next_day=?, notified_day=NULL, orig_day=NULL WHERE id=?', [$c['next_day'], $c['id']]); }
    $tom = date('Y-m-d', strtotime(today() . ' 12:00:00 +1 day'));
    if ($c['next_day'] === $tom && $c['notified_day'] !== $tom && (int)date('G') >= 17) {
      q('UPDATE chores SET notified_day=? WHERE id=?', [$tom, $c['id']]);
      $dueC[$c['site'] . '|' . $c['service']][] = $c['title'];
      $out[] = 'chore ' . $c['id'];
    }
  }
  foreach ($dueC as $k => $titles) { // UN seul message par pizzeria et par service (et pas dans le groupe Telegram)
    [$sk, $sv0] = explode('|', $k); $n = count($titles);
    $msg = 'Demain, ' . ($sv0 === 'midi' ? 'à faire AVANT le service du midi' : ($sv0 === 'both' ? 'au service du midi ou du soir, au choix' : 'au service du soir')) . ' à ' . ($SITES[$sk]['name'] ?? $sk) . ' : ' . ($n > 1 ? $n . ' tâches en plus — ' : '') . implode(', ', $titles);
    $GLOBALS['tg_none'] = true;
    push_roles(['staff'], '🔁 À prévoir demain', $msg, '/', 'latest_push_staff'); push_roles(['manager'], '🔁 À prévoir demain', $msg, '/', 'latest_push_mgr');
    $GLOBALS['tg_none'] = false;
  }
} catch (Throwable $e) {}
// L'IA des photos apprend des décisions des responsables : règles résumées toutes les 3 h s'il y a du nouveau
try { if (ai_on()) { $m = ai_rules_refresh(false); if ($m === 'mis à jour') $out[] = 'règles IA photos'; } } catch (Throwable $e) {}
// Récap du dimanche soir (gérant uniquement, notification)
try {
  if (date('N') === '7' && (int)date('G') >= 18 && !setting('recap_' . today())) {
    set_setting('recap_' . today(), '1'); ensure_reports(); ensure_user_cols();
    $d0 = date('Y-m-d', strtotime(today() . ' 12:00:00 -6 days')); $t0 = $d0 . ' 00:00:00';
    $sv = (int)(row('SELECT COUNT(*) c FROM services WHERE day>=? AND day<=? AND closed_at IS NOT NULL', [$d0, today()])['c'] ?? 0);
    $sx = (int)(row('SELECT COUNT(*) c FROM services WHERE day>=? AND day<=? AND closed_at IS NULL AND alerted=1', [$d0, today()])['c'] ?? 0);
    $al = (int)(row('SELECT COUNT(*) c FROM alerts WHERE created_at>=?', [$t0])['c'] ?? 0);
    $rp = (int)(row("SELECT COUNT(*) c FROM reports WHERE status='open'")['c'] ?? 0);
    $top = row("SELECT user_name n, COUNT(*) c FROM checks WHERE done_at>=? GROUP BY user_name ORDER BY c DESC LIMIT 1", [$t0]);
    $msg = $sv . ' services clôturés' . ($sx ? ', ' . $sx . ' non clôturé(s)' : '') . ' · ' . $al . ' alerte(s) · ' . $rp . ' signalement(s) en attente' . ($top ? ' · 🏆 ' . $top['n'] . ' (' . $top['c'] . ' tâches)' : '');
    push_admins('📊 Récap de la semaine', $msg . ' · détail dans l\'onglet Semaine', '/admin.html');
    $out[] = 'recap';
  }
} catch (Throwable $e) {}
try { ensure_security(); q('DELETE FROM login_log WHERE at<?', [date('Y-m-d H:i:s', time() - 90 * 86400)]); } catch (Throwable $e) {}
// Bilan du soir pour le propriétaire (notification, écrit par l'IA, une fois par jour après la fin des services)
try {
  if (!$closedToday && (int)date('G') * 60 + (int)date('i') >= 22 * 60 + 50 && !setting('bilan_' . today())) {
    set_setting('bilan_' . today(), '1'); ensure_check_photos(); ensure_review_cols(); ensure_planning();
    $f = [];
    foreach ($SITES as $code => $si) {
      foreach (rows('SELECT * FROM services WHERE site=? AND day=? ORDER BY svc', [$code, today()]) as $sv) {
        $n = (int)row('SELECT COUNT(*) c FROM checks WHERE service_id=?', [$sv['id']])['c']; $rf = (int)row("SELECT COUNT(*) c FROM checks WHERE service_id=? AND rv='no'", [$sv['id']])['c'];
        $f[] = $si['name'] . ' · ' . $sv['svc'] . ' : ' . ($sv['closed_at'] ? 'clôturé à ' . substr($sv['closed_at'], 11, 5) . ' par ' . $sv['closed_by'] : 'NON clôturé') . ', ' . $n . ' tâches' . ($rf ? ', ' . $rf . ' photo(s) refusée(s) par un vérificateur' : '');
        // faits recalculés à l'heure du bilan (et non les alertes de la journée, qui peuvent être déjà réglées) : relevés de températures et travail de chaque personne
        $w0 = today() . ' 00:00:00'; $w1 = today() . ' 16:00:00'; $isMidi = $sv['svc'] === 'midi';
        $cond = $isMidi ? 'created_at<?' : 'created_at>=?'; $lim = $isMidi ? $w1 : $w1;
        $mt = []; $lastT = '';
        foreach (rows('SELECT id,name FROM equips WHERE site=? AND active=1', [$code]) as $eq) {
          $tr = row("SELECT MAX(created_at) m FROM temps WHERE equip_id=? AND day=? AND $cond", [$eq['id'], today(), $lim]);
          if (empty($tr['m'])) $mt[] = $eq['name']; elseif ($tr['m'] > $lastT) $lastT = $tr['m'];
        }
        $f[] = '  Relevés de températures (' . $sv['svc'] . ') : ' . ($mt ? 'NON faits : ' . implode(', ', $mt) : 'tous faits' . ($lastT ? ' (dernier à ' . substr($lastT, 11, 5) . ')' : ''));
        $cnt = []; foreach (rows('SELECT user_id,user_name,COUNT(*) c FROM checks WHERE service_id=? GROUP BY user_id,user_name', [$sv['id']]) as $r0) $cnt[(int)$r0['user_id']] = [explode(' ', (string)$r0['user_name'])[0], (int)$r0['c']];
        $lines = []; $seen = [];
        foreach (rows("SELECT s.user_id,s.t_from,s.t_to,u.name FROM shifts s JOIN users u ON u.id=s.user_id WHERE s.site=? AND s.day=? AND s.user_id IS NOT NULL AND COALESCE(s.note,'')<>'École' AND u.role='staff' AND u.active=1", [$code, (string)date('N')]) as $sh) {
          if (($sv['svc'] === 'midi') !== ($sh['t_from'] < '16:00')) continue;
          $uid = (int)$sh['user_id']; $seen[$uid] = 1; $nm = explode(' ', (string)$sh['name'])[0];
          if (!empty($cnt[$uid])) { $lines[] = $nm . ' : ' . $cnt[$uid][1] . ' tâche(s) validée(s)'; continue; }
          $oth = row('SELECT 1 x FROM temps WHERE user_id=? AND day=?', [$uid, today()]) || row('SELECT 1 x FROM receptions WHERE user_id=? AND created_at>=?', [$uid, $w0]) || row('SELECT 1 x FROM oil_log WHERE user_id=? AND created_at>=?', [$uid, $w0]);
          $lines[] = $nm . ' : ' . ($oth ? 'aucune tâche cochée mais a fait des relevés / livraisons' : 'RIEN validé') . ' (prévu ' . $sh['t_from'] . '–' . $sh['t_to'] . ')';
        }
        foreach ($cnt as $uid => $c0) if (!isset($seen[$uid])) $lines[] = $c0[0] . ' : ' . $c0[1] . ' tâche(s) validée(s)';
        if ($lines) $f[] = '  Équipe (' . $sv['svc'] . ') : ' . implode(' ; ', $lines);
      }
    }
    if ($f) {
      foreach (rows('SELECT site,equip_name,val,tmin,tmax FROM temps WHERE day=? AND ok=0', [today()]) as $t) $f[] = 'Température hors limites : ' . ($SITES[$t['site']]['name'] ?? $t['site']) . ' · ' . $t['equip_name'] . ' ' . $t['val'] . '°C (limites ' . $t['tmin'] . ' à ' . $t['tmax'] . ')';
      $al = rows("SELECT msg FROM alerts WHERE created_at>=? AND kind NOT IN ('inactif','temp','service') ORDER BY id DESC LIMIT 6", [today() . ' 00:00:00']); // les alertes « inactif », « relevés manquants » et « service non clôturé » sont recalculées plus haut : elles pouvaient être déjà réglées foreach ($al as $a) $f[] = 'Alerte du jour : ' . mb_substr((string)$a['msg'], 0, 140);
      $facts = implode("\n", $f);
      [$ai] = gemini_text("Tu écris pour le propriétaire de deux pizzerias (PIZZA MUDIO 400 au Tampon et LDB à la Ligne des Bambous) un bilan de fin de journée de 3 lignes maximum, en français simple, ton direct et chaleureux, sans markdown. Commence par l'essentiel (tout va bien, ou ce qui ne va pas), puis un point à surveiller s'il y en a. N'invente rien : uniquement ces faits. Les lignes « Relevés de températures » et « Équipe » sont l'état réel à la fin de la soirée : ne parle d'oubli de relevés ou d'une personne qui n'a rien fait QUE si ces lignes le disent (« NON faits », « RIEN validé »). Un relevé fait en retard compte comme fait.\n\n" . $facts);
      $txt = $ai ?: mb_substr(str_replace("\n", ' · ', $facts), 0, 220);
      push_admins('📋 Bilan du soir', mb_substr($txt, 0, 380), '/admin.html'); $out[] = 'bilan';
    }
  }
} catch (Throwable $e) {}
// Alertes intelligentes : (1) dérive d'une température vers sa limite, (2) tâches validées beaucoup trop vite
try {
  if (setting('derive_on', '0') === '1') foreach (rows('SELECT * FROM equips WHERE active=1') as $e) { // alertes « la température monte/descend » désactivées à la demande du propriétaire (réactivables : réglage derive_on = 1)
    $rs = rows('SELECT val,day FROM temps WHERE equip_id=? AND day>=? ORDER BY id DESC LIMIT 3', [$e['id'], date('Y-m-d', time() - 10 * 86400)]);
    if (count($rs) < 3) continue;
    [$v1, $v2, $v3] = [(float)$rs[0]['val'], (float)$rs[1]['val'], (float)$rs[2]['val']];
    $tmin = (float)$e['tmin']; $tmax = (float)$e['tmax']; $mg = max(1.5, ($tmax - $tmin) * 0.25);
    $dir = null;
    if ($v1 > $v2 && $v2 > $v3 && $v1 - $v3 >= 1.0 && $v1 <= $tmax && $tmax - $v1 <= $mg) $dir = ['monte', $tmax, 'max'];
    elseif ($v1 < $v2 && $v2 < $v3 && $v3 - $v1 >= 1.0 && $v1 >= $tmin && $v1 - $tmin <= $mg) $dir = ['descend', $tmin, 'min'];
    if (!$dir) continue;
    $k = 'dr_' . $e['id'] . '_' . today(); if (setting($k)) continue; set_setting($k, '1');
    $f = fn($x) => rtrim(rtrim(number_format($x, 1, '.', ''), '0'), '.');
    new_alert('derive', (string)$e['site'], $e['name'] . ' : la température ' . $dir[0] . ' à chaque relevé (' . $f($v3) . ' → ' . $f($v2) . ' → ' . $f($v1) . '°C) et approche la limite ' . $dir[2] . ' de ' . $f($dir[1]) . '°C. À contrôler avant que ça dépasse (joint, thermostat, porte, aération).');
    $out[] = 'dérive ' . $e['name'];
  }
} catch (Throwable $e) {}
try {
  foreach (rows('SELECT id,site,svc,day FROM services WHERE closed_at IS NOT NULL AND closed_at>=?', [date('Y-m-d H:i:s', time() - 86400)]) as $sv) {
    $k = 'qf_' . $sv['id']; if (setting($k)) continue; set_setting($k, '1');
    $by = [];
    foreach (rows('SELECT user_id,user_name,done_at,photo FROM checks WHERE service_id=? ORDER BY done_at', [$sv['id']]) as $c) $by[$c['user_id']][] = $c;
    foreach ($by as $cs) {
      if (count($cs) < 6) continue; // moins sensible : les employés font souvent toutes les tâches puis prennent les photos à la suite, ce qui est normal
      $span = strtotime(end($cs)['done_at']) - strtotime($cs[0]['done_at']);
      if ($span > 120 || $span / (count($cs) - 1) >= 8) continue; // alerte seulement si les tâches sont validées à moins de 8 secondes d'intervalle en moyenne (trop court pour une vraie photo)
      new_alert('rapide', (string)$sv['site'], explode(' ', $cs[0]['user_name'])[0] . ' a validé ' . count($cs) . ' tâches en ' . ($span < 60 ? $span . ' secondes' : '2 minutes') . ' (service du ' . $sv['svc'] . ' du ' . $sv['day'] . ') : le nettoyage a-t-il vraiment été fait ? Regarde les photos dans Rapports.', false);
      $out[] = 'trop rapide ' . $cs[0]['user_name'];
    }
  }
} catch (Throwable $e) {}
// Mise à jour automatique : si une nouvelle version est publiée sur GitHub, elle s'installe toute seule (contrôle de syntaxe + copie de sauvegarde déjà prévus). Pour l'arrêter : réglage auto_update = 0.
$upd = null;
try {
  if (setting('auto_update', '1') !== '0') {
    $sha = gh_sha();
    set_setting('upd_check', now() . ' · ' . ($sha === '' ? 'GitHub injoignable (nouvel essai au prochain passage)' : ($sha === setting('upd_sha', '') ? 'déjà à jour' : ($sha === setting('skip_sha', '') ? 'version ignorée après un retour en arrière' : 'nouvelle version trouvée'))));
    if ($sha && $sha !== setting('upd_sha', '') && $sha !== setting('skip_sha', '')) {
      $r = run_update();
      if (!empty($r['ok'])) {
        set_setting('upd_sha', $sha); $upd = $r['changed'] ?? [];
        if ($upd) { // contrôle : le site répond encore ? sinon retour automatique à la version d'avant
          $ch = curl_init('https://equipe.pizzamudio.re/api.php?a=state'); curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_HTTPHEADER => ['X-EQ: 1']]);
          $body = (string)curl_exec($ch); curl_close($ch); $js = json_decode($body, true);
          if (!is_array($js) || empty($js['ok'])) { $rb = rollback_last(); $upd = 'plantage détecté, retour à la version précédente : ' . (!empty($rb['ok']) ? 'ok' : ($rb['error'] ?? '?')); }
        }
      } else { $upd = 'échec : ' . ($r['error'] ?? '?'); set_setting('upd_check', now() . ' · ' . $upd); }
    }
  }
} catch (Throwable $e) {}
try { // rappel urgent chaque mardi dès 10h30 pour le responsable : caisses à finaliser et à remettre à Manu le midi même ; la tâche reste active jusqu'à sa confirmation (rappel toutes les heures le jour même)
  $cs = json_decode((string)setting('caisses', '{}'), true) ?: []; $rm = row("SELECT id FROM users WHERE active=1 AND role='manager' ORDER BY id LIMIT 1"); $hm = date('H:i');
  if ($rm) {
    if (date('N') === '2' && $hm >= '10:30' && $hm <= '13:30' && ($cs['day'] ?? '') !== today()) {
      $cs = ['day' => today(), 'pending' => 1, 'last' => time()]; set_setting('caisses', json_encode($cs));
      $GLOBALS['tg_none'] = true; push_user((int)$rm['id'], '🚨 URGENT : les caisses', 'Récupère et finalise les caisses, puis donne-les à Manu (Emmanuel) ce midi même. Ouvre l\'appli pour confirmer quand c\'est fait.', '/'); $GLOBALS['tg_none'] = false;
    } elseif (!empty($cs['pending']) && ($cs['day'] ?? '') === today() && $hm <= '22:30' && time() - (int)($cs['last'] ?? 0) >= 3600) {
      $cs['last'] = time(); set_setting('caisses', json_encode($cs));
      $GLOBALS['tg_none'] = true; push_user((int)$rm['id'], '🚨 RAPPEL : les caisses', 'Les caisses ne sont pas encore confirmées remises à Manu. Touche pour confirmer.', '/'); $GLOBALS['tg_none'] = false;
    }
  }
} catch (Throwable $e) {}
try { prices_process_pending(); } catch (Throwable $e) {}
try { ai_check_alert(); } catch (Throwable $e) {} // trop de ratés de l'IA : prévient le propriétaire (suggère Claude en renfort) // lecture IA des bons de livraison récents (prix TTC par article)
try { resync_open(current_svc()); } catch (Throwable $e) {} // répartition remise à jour à chaque passage
$gp = time() - (int)strtotime((string)setting('cron_last', '2000-01-01')); if ($gp >= 60 && $gp <= 7200) set_setting('cron_gap', (string)$gp); // intervalle réel entre deux passages (pour le compte à rebours de l'admin)
set_setting('cron_last', now());
echo json_encode(['ok' => true, 'alerts' => $out, 'photos_purged' => $n, 'update' => $upd]);
