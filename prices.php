<?php
// Suivi des prix : l'IA lit les factures / bons de livraison et tient un tableau des prix TTC par article.
// Réservé au gérant. Alerte à chaque hausse d'un prix déjà connu.

function ensure_prices(): void {
  static $done = false; if ($done) return; $done = true;
  $sqlite = db()->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite';
  $ai = $sqlite ? 'INTEGER PRIMARY KEY AUTOINCREMENT' : 'INT AUTO_INCREMENT PRIMARY KEY';
  $tail = $sqlite ? '' : ' ENGINE=InnoDB DEFAULT CHARSET=utf8mb4';
  db()->exec("CREATE TABLE IF NOT EXISTS inv_docs(id $ai, src VARCHAR(10), recep_id INT NULL, supplier VARCHAR(100) NULL, doc_date VARCHAR(10) NULL, photo TEXT NULL, status VARCHAR(10), tries INT DEFAULT 0, note VARCHAR(200) NULL, created_at VARCHAR(19))$tail");
  db()->exec("CREATE TABLE IF NOT EXISTS inv_items(id $ai, doc_id INT, supplier VARCHAR(100), name VARCHAR(160), nkey VARCHAR(160), qty REAL NULL, unit VARCHAR(20) NULL, ttc REAL, vat REAL NULL, est TINYINT DEFAULT 0, day VARCHAR(10), created_at VARCHAR(19))$tail");
}

function price_key(string $s): string { // clé de rapprochement : sans accents, sans majuscules, sans ponctuation
  $s = mb_strtolower(trim($s));
  $s = strtr($s, ['à' => 'a', 'â' => 'a', 'ä' => 'a', 'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e', 'î' => 'i', 'ï' => 'i', 'ô' => 'o', 'ö' => 'o', 'ù' => 'u', 'û' => 'u', 'ü' => 'u', 'ç' => 'c', 'œ' => 'oe']);
  $s = preg_replace('/[^a-z0-9]+/', ' ', $s);
  return mb_substr(trim((string)$s), 0, 150);
}

// Envoie les images/PDF à Gemini et renvoie le JSON lu : [tableau|null, erreur]
function gemini_invoice(array $files): array { // $files : [['path'=>..., 'mime'=>...], ...]
  $key = setting('gemini_key', ''); if ($key === '' || !function_exists('curl_init')) return [null, 'pas de clé Gemini'];
  $prompt = "Tu lis une facture ou un bon de livraison d'un fournisseur de pizzeria (La Réunion, TVA normale 8,5 %, réduite 2,1 %). "
    . "Réponds uniquement en JSON : {\"supplier\":\"nom du fournisseur\",\"date\":\"AAAA-MM-JJ ou null\",\"has_prices\":true|false,\"lines\":[{\"name\":\"désignation de l'article\",\"qty\":nombre ou null,\"unit\":\"kg|pce|l|colis|carton|sac|autre\",\"unit_price_ht\":prix unitaire HT ou null,\"unit_price_ttc\":prix unitaire TTC ou null,\"line_total_ht\":total HT de la ligne ou null,\"vat_rate\":taux de TVA en % ou null}]}. "
    . "Règles : un seul prix par unité (pas le total), ne mélange pas les colonnes, recopie les désignations telles qu'écrites, ignore les lignes de transport, remises globales et totaux. Si le document n'a aucun prix, mets has_prices à false et lines à []. N'invente rien : mets null si tu n'es pas sûr.";
  $parts = [['text' => $prompt]];
  foreach (array_slice($files, 0, 5) as $f) { $b = @file_get_contents($f['path']); if ($b === false) continue; $parts[] = ['inline_data' => ['mime_type' => $f['mime'], 'data' => base64_encode($b)]]; }
  if (count($parts) < 2) return [null, 'document illisible'];
  $body = json_encode(['contents' => [['role' => 'user', 'parts' => $parts]], 'generationConfig' => ['temperature' => 0, 'maxOutputTokens' => 6000, 'responseMimeType' => 'application/json']]);
  $models = array_filter([setting('gemini_model', '')]) ?: array_slice(gemini_models($key), 0, 2);
  if (!$models) return [null, 'aucun modèle Gemini disponible'];
  $err = '';
  foreach ($models as $model) {
    $urls = ['https://generativelanguage.googleapis.com/v1beta/models/' . $model . ':generateContent'];
    if (strncmp($key, 'AQ.', 3) === 0) $urls[] = 'https://aiplatform.googleapis.com/v1/publishers/google/models/' . $model . ':generateContent';
    foreach ($urls as $url) {
      $ch = curl_init($url);
      curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 40, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'x-goog-api-key: ' . $key]]);
      $res = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
      $j = json_decode((string)$res, true);
      if ($code === 200 && isset($j['candidates'][0]['content']['parts'][0]['text'])) {
        $t = json_decode($j['candidates'][0]['content']['parts'][0]['text'], true);
        if (is_array($t) && isset($t['lines'])) return [$t, ''];
        return [null, 'réponse inattendue de l\'IA'];
      }
      $err = 'HTTP ' . $code . (isset($j['error']['message']) ? ' : ' . mb_substr((string)$j['error']['message'], 0, 120) : '');
      if (in_array($code, [401, 403], true)) continue;
      if ($code !== 404 && $code !== 400) return [null, $err];
      break;
    }
  }
  return [null, $err ?: 'échec'];
}

// Enregistre les lignes lues, compare avec le dernier prix connu, prévient en cas de hausse. Renvoie un résumé.
function price_store(int $docId, array $t, ?string $supplierHint = null): array {
  ensure_prices();
  $sup = trim((string)($t['supplier'] ?? '')) ?: (string)$supplierHint; $sup = mb_substr($sup !== '' ? $sup : 'Fournisseur inconnu', 0, 100);
  $date = (isset($t['date']) && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$t['date'])) ? $t['date'] : today();
  $n = 0; $hikes = []; $seen = [];
  foreach (array_slice((array)($t['lines'] ?? []), 0, 80) as $l) {
    $name = trim((string)($l['name'] ?? '')); if ($name === '' || mb_strlen($name) > 160) continue;
    $vat = isset($l['vat_rate']) && is_numeric($l['vat_rate']) ? (float)$l['vat_rate'] : null; if ($vat !== null && ($vat < 0 || $vat > 30)) $vat = null;
    $ttc = isset($l['unit_price_ttc']) && is_numeric($l['unit_price_ttc']) ? (float)$l['unit_price_ttc'] : null; $est = 0;
    if ($ttc === null) {
      $ht = isset($l['unit_price_ht']) && is_numeric($l['unit_price_ht']) ? (float)$l['unit_price_ht'] : null;
      $qty = isset($l['qty']) && is_numeric($l['qty']) && (float)$l['qty'] > 0 ? (float)$l['qty'] : null;
      if ($ht === null && $qty && isset($l['line_total_ht']) && is_numeric($l['line_total_ht'])) $ht = (float)$l['line_total_ht'] / $qty;
      if ($ht === null) continue;
      if ($vat === null) { $vat = 8.5; $est = 1; } // taux non lu : TVA normale supposée (prix marqué « estimé »)
      $ttc = $ht * (1 + $vat / 100);
    }
    $ttc = round($ttc, 2); if ($ttc <= 0 || $ttc > 20000) continue;
    $nk = price_key($name); if ($nk === '' || isset($seen[$nk])) continue; $seen[$nk] = 1;
    $prev = row('SELECT ttc,day FROM inv_items WHERE supplier=? AND nkey=? ORDER BY day DESC, id DESC LIMIT 1', [$sup, $nk]);
    $unit = mb_substr(trim((string)($l['unit'] ?? '')), 0, 20) ?: null; $qtyv = isset($l['qty']) && is_numeric($l['qty']) ? (float)$l['qty'] : null;
    q('INSERT INTO inv_items(doc_id,supplier,name,nkey,qty,unit,ttc,vat,est,day,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', [$docId, $sup, mb_substr($name, 0, 160), $nk, $qtyv, $unit, $ttc, $vat, $est, $date, now()]);
    $n++;
    if ($prev && $ttc > (float)$prev['ttc'] + 0.004) $hikes[] = ['name' => $name, 'from' => (float)$prev['ttc'], 'to' => $ttc, 'pct' => ($ttc / (float)$prev['ttc'] - 1) * 100];
  }
  q('UPDATE inv_docs SET supplier=?, doc_date=?, status=?, note=? WHERE id=?', [$sup, $date, $n ? 'ok' : 'noprice', $n ? null : 'aucun prix lu', $docId]);
  if ($hikes) {
    usort($hikes, fn($a, $b) => $b['pct'] <=> $a['pct']);
    $f = fn($x) => number_format($x, 2, ',', '') . ' €';
    $lines = array_map(fn($h) => $h['name'] . ' ' . $f($h['from']) . ' → ' . $f($h['to']) . ' (+' . number_format($h['pct'], 1, ',', '') . ' %)', array_slice($hikes, 0, 3));
    push_roles(['admin'], '📈 Hausse de prix · ' . $sup, implode(' · ', $lines) . (count($hikes) > 3 ? ' · +' . (count($hikes) - 3) . ' autre(s)' : ''), '/admin.html#prix', 'latest_push');
  }
  return ['items' => $n, 'hikes' => count($hikes), 'supplier' => $sup];
}

function price_files_from_names(string $csv): array { // photos du dossier photos/ → pour Gemini
  $out = [];
  foreach (explode(',', $csv) as $f) { $f = trim($f); if (preg_match('~^[0-9]{4}-[0-9]{2}/[A-Za-z0-9_]+\.jpg$~', $f) && is_file(DATA_DIR . '/photos/' . $f)) $out[] = ['path' => DATA_DIR . '/photos/' . $f, 'mime' => 'image/jpeg']; }
  return $out;
}

// Passage automatique (cron) : lit les bons de livraison des 3 derniers jours pas encore traités (2 par passage au plus)
function prices_process_pending(): array {
  ensure_prices(); ensure_recep();
  if (setting('gemini_key', '') === '' || setting('prices_auto', '1') === '0') return [];
  $since = date('Y-m-d', time() - 3 * 86400); $log = [];
  $todo = rows("SELECT r.id,r.supplier,r.photo FROM receptions r WHERE r.day>=? AND r.photo IS NOT NULL AND r.photo<>'' AND NOT EXISTS (SELECT 1 FROM inv_docs d WHERE d.recep_id=r.id AND (d.status<>'todo' OR d.tries>=3)) ORDER BY r.id LIMIT 2", [$since]);
  foreach ($todo as $r) {
    $d = row('SELECT id,tries FROM inv_docs WHERE recep_id=?', [$r['id']]);
    if (!$d) { q("INSERT INTO inv_docs(src,recep_id,supplier,photo,status,tries,created_at) VALUES('recep',?,?,?,'todo',0,?)", [$r['id'], $r['supplier'], $r['photo'], now()]); $d = ['id' => (int)db()->lastInsertId(), 'tries' => 0]; }
    [$t, $err] = gemini_invoice(price_files_from_names((string)$r['photo']));
    if ($t === null) { q('UPDATE inv_docs SET tries=tries+1, note=? WHERE id=?', [mb_substr($err, 0, 190), $d['id']]); if ((int)$d['tries'] + 1 >= 3) q("UPDATE inv_docs SET status='error' WHERE id=?", [$d['id']]); $log[] = 'recep ' . $r['id'] . ' : ' . $err; continue; }
    $s = price_store((int)$d['id'], $t, (string)$r['supplier']); $log[] = 'recep ' . $r['id'] . ' : ' . $s['items'] . ' prix';
  }
  return $log;
}
