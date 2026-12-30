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
  foreach (['bad TINYINT DEFAULT 0', 'ht REAL NULL', 'pack_ht REAL NULL', 'pack_qty REAL NULL', 'pack_ttc REAL NULL', 'site VARCHAR(10) NULL', 'cat VARCHAR(10) NULL'] as $c) { try { db()->exec('ALTER TABLE inv_items ADD COLUMN ' . $c); } catch (Throwable $e) {} }
  try { db()->exec('ALTER TABLE inv_docs ADD COLUMN site VARCHAR(10) NULL'); } catch (Throwable $e) {}
  db()->exec("CREATE TABLE IF NOT EXISTS inv_stock(id $ai, site VARCHAR(10), period VARCHAR(7), supplier VARCHAR(100), nkey VARCHAR(160), name VARCHAR(160), qty REAL NULL, updated_at VARCHAR(19))$tail");
  try { db()->exec('ALTER TABLE inv_stock ADD COLUMN opened TINYINT DEFAULT 0'); } catch (Throwable $e) {}
  if (!setting('prix_cat_fill')) { // rayon (boissons / frais / surgelé / sec) deviné d'après le nom pour les articles déjà lus ; modifiable à la main
    set_setting('prix_cat_fill', '1');
    try { foreach (rows("SELECT DISTINCT supplier,nkey,name FROM inv_items WHERE cat IS NULL") as $r0) q("UPDATE inv_items SET cat=? WHERE supplier=? AND nkey=? AND cat IS NULL", [price_cat_guess((string)$r0['name']), $r0['supplier'], $r0['nkey']]); } catch (Throwable $e) {}
  }
  if (!setting('prix_cat_fix1')) { // demande d'Emmanuel : raclette, queue de camaron, magret de canard, frites, demi-baguette = frais
    set_setting('prix_cat_fix1', '1');
    try { foreach (rows("SELECT DISTINCT supplier,nkey,name FROM inv_items") as $r0) { $n0 = mb_strtolower((string)$r0['name']); foreach (['raclette', 'camaron', 'magret', 'frites', 'baguette'] as $w0) if (str_contains($n0, $w0)) { q("UPDATE inv_items SET cat='frais' WHERE supplier=? AND nkey=?", [$r0['supplier'], $r0['nkey']]); break; } } } catch (Throwable $e) {}
  }
  if (!setting('prix_cat_fix2')) { // demande d'Emmanuel : chili / piment = sec
    set_setting('prix_cat_fix2', '1');
    try { foreach (rows("SELECT DISTINCT supplier,nkey,name FROM inv_items") as $r0) { $n0 = mb_strtolower((string)$r0['name']); if (str_contains($n0, 'chili') || str_contains($n0, 'chilli') || str_contains($n0, 'piment')) q("UPDATE inv_items SET cat='sec' WHERE supplier=? AND nkey=?", [$r0['supplier'], $r0['nkey']]); } } catch (Throwable $e) {}
  }
  if (!setting('prix_cat_fix3')) { // demande d'Emmanuel : desperados = boissons
    set_setting('prix_cat_fix3', '1');
    try { foreach (rows("SELECT DISTINCT supplier,nkey,name FROM inv_items") as $r0) if (str_contains(mb_strtolower((string)$r0['name']), 'desperados')) q("UPDATE inv_items SET cat='boissons' WHERE supplier=? AND nkey=?", [$r0['supplier'], $r0['nkey']]); } catch (Throwable $e) {}
  }
  if (!setting('prix_cat_fix4')) { // demande d'Emmanuel : san pellegrino = boissons
    set_setting('prix_cat_fix4', '1');
    try { foreach (rows("SELECT DISTINCT supplier,nkey,name FROM inv_items") as $r0) if (str_contains(mb_strtolower((string)$r0['name']), 'pellegrino')) q("UPDATE inv_items SET cat='boissons' WHERE supplier=? AND nkey=?", [$r0['supplier'], $r0['nkey']]); } catch (Throwable $e) {}
  }
  if (!setting('prix_cat_fix5')) { // articles encore « non classés » : nouvelle tentative avec les mots ajoutés (SURG, cl, essuie-mains…)
    set_setting('prix_cat_fix5', '1');
    try { foreach (rows("SELECT DISTINCT supplier,nkey,name FROM inv_items WHERE cat='autre' OR cat IS NULL") as $r0) { $g0 = price_cat_guess((string)$r0['name']); if ($g0 !== 'autre') q("UPDATE inv_items SET cat=? WHERE supplier=? AND nkey=? AND (cat='autre' OR cat IS NULL)", [$g0, $r0['supplier'], $r0['nkey']]); } } catch (Throwable $e) {}
  }
  if (!setting('boites_pizza_inv_1')) { set_setting('boites_pizza_inv_1', '1'); try { // demande d'Emmanuel (30/12) : « Boite Pizza 33cm » et « Boite Pizza 26 cm » dans l'inventaire des deux pizzerias (sans prix tant qu'aucune facture ne les a lus)
    foreach (['400', 'ldb'] as $s0) foreach (['26', '33', '40'] as $d0) {
      if (row("SELECT id FROM inv_items WHERE site=? AND COALESCE(bad,0)=0 AND LOWER(name) LIKE ?", [$s0, '%boite pizza ' . $d0 . '%'])) continue; // déjà dans la liste
      $nm = 'Boite Pizza ' . $d0 . ' cm'; $sup = (string)(row("SELECT supplier FROM inv_items WHERE site=? AND LOWER(name) LIKE '%boite pizza%' ORDER BY id DESC LIMIT 1", [$s0])['supplier'] ?? 'Divers');
      q('INSERT INTO inv_items(doc_id,supplier,name,nkey,qty,unit,ttc,ht,vat,est,day,created_at,site,cat) VALUES(NULL,?,?,?,NULL,NULL,NULL,NULL,NULL,0,?,?,?,?)', [$sup, $nm, price_key($nm), date('Y-m-d'), now(), $s0, 'sec']);
    }
  } catch (Throwable $e) {} }
  if (!setting('seau_mayo_ldb_1')) { set_setting('seau_mayo_ldb_1', '1'); try { // demande d'Emmanuel (30/12) : « Seau de mayonnaise » manquait à l'inventaire de LDB
    if (!row("SELECT id FROM inv_items WHERE site='ldb' AND COALESCE(bad,0)=0 AND LOWER(name) LIKE '%seau%mayo%'")) q('INSERT INTO inv_items(doc_id,supplier,name,nkey,qty,unit,ttc,ht,vat,est,day,created_at,site,cat) VALUES(NULL,?,?,?,NULL,NULL,NULL,NULL,NULL,0,?,?,?,?)', ['Divers', 'Seau de mayonnaise', price_key('Seau de mayonnaise'), date('Y-m-d'), now(), 'ldb', 'sec']);
  } catch (Throwable $e) {} }
  if (!setting('seau_miel_ldb_1')) { set_setting('seau_miel_ldb_1', '1'); try { // demande d'Emmanuel (30/12) : « Seau de miel » manquait à l'inventaire de LDB
    if (!row("SELECT id FROM inv_items WHERE site='ldb' AND COALESCE(bad,0)=0 AND LOWER(name) LIKE '%seau%miel%'")) q('INSERT INTO inv_items(doc_id,supplier,name,nkey,qty,unit,ttc,ht,vat,est,day,created_at,site,cat) VALUES(NULL,?,?,?,NULL,NULL,NULL,NULL,NULL,0,?,?,?,?)', ['Divers', 'Seau de miel', price_key('Seau de miel'), date('Y-m-d'), now(), 'ldb', 'sec']);
  } catch (Throwable $e) {} }
  if (!setting('desperados_400_1')) { try { // demande d'Emmanuel (30/12) : « DESPERADOS 5.9 BTE 50CLX24 » devient « DESPERADOS 5.9 BTE 50Cl » (400) + ajout de « DESPERADOS 5.9 RED 50Cl »
    $o = row("SELECT supplier,nkey FROM inv_items WHERE site='400' AND COALESCE(bad,0)=0 AND LOWER(name) LIKE 'desperados 5.9 bte 50clx24%' ORDER BY id DESC LIMIT 1");
    if ($o) { set_setting('desperados_400_1', '1');
      $ov = json_decode((string)setting('name_override', ''), true) ?: []; $ov['400|' . $o['supplier'] . '|' . $o['nkey']] = 'DESPERADOS 5.9 BTE 50Cl'; set_setting('name_override', json_encode($ov, JSON_UNESCAPED_UNICODE));
      $nm = 'DESPERADOS 5.9 RED 50Cl'; if (!row("SELECT id FROM inv_items WHERE site='400' AND COALESCE(bad,0)=0 AND LOWER(name) LIKE 'desperados 5.9 red%'"))
        q('INSERT INTO inv_items(doc_id,supplier,name,nkey,qty,unit,ttc,ht,vat,est,day,created_at,site,cat) VALUES(NULL,?,?,?,NULL,NULL,NULL,NULL,NULL,0,?,?,?,?)', [$o['supplier'], $nm, price_key($nm), date('Y-m-d'), now(), '400', 'boissons']);
    }
  } catch (Throwable $e) {} }
  if (!setting('desperados_all_1')) { try { // demande d'Emmanuel (30/12) : plus de « X24 » / « X12 » dans les noms Desperados ; mêmes noms aux deux pizzerias
    $ov = json_decode((string)setting('name_override', ''), true) ?: []; $okAll = true;
    $ren = function (string $s0, string $like, string $new) use (&$ov) { $o = row("SELECT supplier,nkey FROM inv_items WHERE site=? AND COALESCE(bad,0)=0 AND LOWER(name) LIKE ? ORDER BY id DESC LIMIT 1", [$s0, $like]); if (!$o) return false; $ov[$s0 . '|' . $o['supplier'] . '|' . $o['nkey']] = $new; return $o['supplier']; };
    $add = function (string $s0, string $nm, string $sup) { if (!row("SELECT id FROM inv_items WHERE site=? AND COALESCE(bad,0)=0 AND LOWER(name)=?", [$s0, mb_strtolower($nm)])) q('INSERT INTO inv_items(doc_id,supplier,name,nkey,qty,unit,ttc,ht,vat,est,day,created_at,site,cat) VALUES(NULL,?,?,?,NULL,NULL,NULL,NULL,NULL,0,?,?,?,?)', [$sup, $nm, price_key($nm), date('Y-m-d'), now(), $s0, 'boissons']); };
    foreach (['400', 'ldb'] as $s0) { $ren($s0, 'desperados red 5.9%vp 24x33cl%', 'DESPERADOS RED 5.9 VP 33Cl'); }
    $sup = $ren('ldb', 'desperados red 5.9%bte 50clx12%', 'DESPERADOS 5.9 RED 50Cl'); if ($sup) $add('ldb', 'DESPERADOS 5.9 BTE 50Cl', $sup); else $okAll = false;
    set_setting('name_override', json_encode($ov, JSON_UNESCAPED_UNICODE)); if ($okAll) set_setting('desperados_all_1', '1');
  } catch (Throwable $e) {} }
  if (!setting('boites_400_final_1')) { try { // demande d'Emmanuel (30/12) : au 400, seulement 3 lignes « boîte à pizza » (26 / 33 / 40 cm, paquets de 100) ; les autres sont masquées, jamais supprimées
    $k26 = row("SELECT id FROM inv_items WHERE site='400' AND COALESCE(bad,0)=0 AND name='BOITE PIZZA 26CM x100' ORDER BY id DESC LIMIT 1");
    $k33 = row("SELECT supplier,nkey FROM inv_items WHERE site='400' AND COALESCE(bad,0)=0 AND LOWER(name) LIKE 'boite pizza z33cm%' ORDER BY id DESC LIMIT 1");
    $k40 = row("SELECT supplier,nkey FROM inv_items WHERE site='400' AND COALESCE(bad,0)=0 AND LOWER(name) LIKE 'boite a pizza 40cm%' ORDER BY id DESC LIMIT 1");
    if ($k26 && $k33 && $k40) { set_setting('boites_400_final_1', '1');
      $ov = json_decode((string)setting('name_override', ''), true) ?: [];
      $ov['400|' . $k33['supplier'] . '|' . $k33['nkey']] = 'BOITE PIZZA Z33CM x 100'; $ov['400|' . $k40['supplier'] . '|' . $k40['nkey']] = 'BOITE A PIZZA 40CM / 100'; set_setting('name_override', json_encode($ov, JSON_UNESCAPED_UNICODE));
      foreach (rows("SELECT id,supplier,nkey,name FROM inv_items WHERE site='400' AND COALESCE(bad,0)=0 AND (LOWER(name) LIKE '%boite%pizza%' OR LOWER(name) LIKE '%boites a pizza%')") as $r0) {
        $keep = ($r0['supplier'] . '|' . $r0['nkey'] === $k33['supplier'] . '|' . $k33['nkey']) || ($r0['supplier'] . '|' . $r0['nkey'] === $k40['supplier'] . '|' . $k40['nkey']) || $r0['name'] === 'BOITE PIZZA 26CM x100';
        if (!$keep) q('UPDATE inv_items SET bad=1 WHERE id=?', [$r0['id']]); }
    }
  } catch (Throwable $e) {} }
  if (!setting('eau15_ldb_1')) { set_setting('eau15_ldb_1', '1'); try { // demande d'Emmanuel (30/12) : « EAU 1,5L » manquait à l'inventaire de LDB
    if (!row("SELECT id FROM inv_items WHERE site='ldb' AND COALESCE(bad,0)=0 AND LOWER(name) LIKE 'eau%1,5%'")) { $sup = (string)(row("SELECT supplier FROM inv_items WHERE site='ldb' AND LOWER(name) LIKE 'eau bagatelle%' ORDER BY id DESC LIMIT 1")['supplier'] ?? 'Divers');
      q('INSERT INTO inv_items(doc_id,supplier,name,nkey,qty,unit,ttc,ht,vat,est,day,created_at,site,cat) VALUES(NULL,?,?,?,NULL,NULL,NULL,NULL,NULL,0,?,?,?,?)', [$sup, 'EAU 1,5L', price_key('EAU 1,5L'), date('Y-m-d'), now(), 'ldb', 'boissons']); }
  } catch (Throwable $e) {} }
  if (!setting('pokka_ldb_1')) { set_setting('pokka_ldb_1', '1'); try { // demande d'Emmanuel (30/12) : Pokka passion 50cl et Pokka mangue 50cl manquaient à l'inventaire de LDB (ajout sans prix, rien de retiré)
    $sup = (string)(row("SELECT supplier FROM inv_items WHERE site='ldb' AND LOWER(name) LIKE 'pokka%' ORDER BY id DESC LIMIT 1")['supplier'] ?? 'Divers');
    foreach (['POKKA FRUIT DE LA PASSION PET 50CL', 'POKKA MANGUE PET 50CL'] as $nm) {
      $w = (strpos($nm, 'PASSION') !== false) ? '%passion%' : '%mangue%';
      if (!row("SELECT id FROM inv_items WHERE site='ldb' AND COALESCE(bad,0)=0 AND LOWER(name) LIKE 'pokka%' AND LOWER(name) LIKE ?", [$w]))
        q('INSERT INTO inv_items(doc_id,supplier,name,nkey,qty,unit,ttc,ht,vat,est,day,created_at,site,cat) VALUES(NULL,?,?,?,NULL,NULL,NULL,NULL,NULL,0,?,?,?,?)', [$sup, $nm, price_key($nm), date('Y-m-d'), now(), 'ldb', 'boissons']);
    }
  } catch (Throwable $e) {} }
  if (!setting('desperados_bte33_ldb_1')) { set_setting('desperados_bte33_ldb_1', '1'); try { // demande d'Emmanuel (30/12) : « DESPERADOS RED 5.9° BTE 33cl » manquait à LDB (ajout sans prix)
    if (!row("SELECT id FROM inv_items WHERE site='ldb' AND COALESCE(bad,0)=0 AND LOWER(name) LIKE '%desperados%bte%33%'")) { $sup = (string)(row("SELECT supplier FROM inv_items WHERE site='ldb' AND LOWER(name) LIKE '%desperados%' ORDER BY id DESC LIMIT 1")['supplier'] ?? 'Divers');
      q('INSERT INTO inv_items(doc_id,supplier,name,nkey,qty,unit,ttc,ht,vat,est,day,created_at,site,cat) VALUES(NULL,?,?,?,NULL,NULL,NULL,NULL,NULL,0,?,?,?,?)', [$sup, 'DESPERADOS RED 5.9 BTE 33Cl', price_key('DESPERADOS RED 5.9 BTE 33Cl'), date('Y-m-d'), now(), 'ldb', 'boissons']); }
  } catch (Throwable $e) {} }
  if (!setting('desperados_bte33_400_1')) { set_setting('desperados_bte33_400_1', '1'); try { // demande d'Emmanuel (30/12) : « DESPERADOS RED 5.9 BTE 33Cl » ajouté au 400 (sans prix)
    if (!row("SELECT id FROM inv_items WHERE site='400' AND COALESCE(bad,0)=0 AND LOWER(name) LIKE '%desperados%bte%33%'")) { $sup = (string)(row("SELECT supplier FROM inv_items WHERE site='400' AND LOWER(name) LIKE '%desperados%' ORDER BY id DESC LIMIT 1")['supplier'] ?? 'Divers');
      q('INSERT INTO inv_items(doc_id,supplier,name,nkey,qty,unit,ttc,ht,vat,est,day,created_at,site,cat) VALUES(NULL,?,?,?,NULL,NULL,NULL,NULL,NULL,0,?,?,?,?)', [$sup, 'DESPERADOS RED 5.9 BTE 33Cl', price_key('DESPERADOS RED 5.9 BTE 33Cl'), date('Y-m-d'), now(), '400', 'boissons']); }
  } catch (Throwable $e) {} }
  if (!setting('desperados_bte33_name_1')) { try { // demande d'Emmanuel (30/12) : la ligne s'appelle exactement « DESPERADOS 5.9° BTE 33Cl » (sans RED), aux deux pizzerias ; les quantités déjà comptées restent
    $ov = json_decode((string)setting('name_override', ''), true) ?: []; $n = 0;
    foreach (['400', 'ldb'] as $st) { $r0 = row("SELECT supplier,nkey FROM inv_items WHERE site=? AND COALESCE(bad,0)=0 AND name='DESPERADOS RED 5.9 BTE 33Cl' ORDER BY id LIMIT 1", [$st]); if ($r0) { $ov[$st . '|' . $r0['supplier'] . '|' . $r0['nkey']] = 'DESPERADOS 5.9° BTE 33Cl'; $n++; } }
    if ($n) { set_setting('name_override', json_encode($ov, JSON_UNESCAPED_UNICODE)); if ($n >= 2) set_setting('desperados_bte33_name_1', '1'); }
  } catch (Throwable $e) {} }
  if (!setting('desperados_bte33_deux_1')) { try { // demande d'Emmanuel (30/12) : DEUX articles différents au 400 et à LDB : « DESPERADOS RED 5.9° BTE 33Cl » (celui déjà compté) et « DESPERADOS 5.9° BTE 33Cl » (sans RED, nouveau, vide)
    $ov = json_decode((string)setting('name_override', ''), true) ?: []; $n = 0;
    foreach (['400', 'ldb'] as $st) { $r0 = row("SELECT supplier,nkey FROM inv_items WHERE site=? AND COALESCE(bad,0)=0 AND name='DESPERADOS RED 5.9 BTE 33Cl' ORDER BY id LIMIT 1", [$st]); if (!$r0) continue;
      $ov[$st . '|' . $r0['supplier'] . '|' . $r0['nkey']] = 'DESPERADOS RED 5.9° BTE 33Cl';
      $nk = price_key('DESPERADOS 5.9° BTE 33Cl'); if (!row("SELECT id FROM inv_items WHERE site=? AND supplier=? AND nkey=?", [$st, $r0['supplier'], $nk])) q('INSERT INTO inv_items(doc_id,supplier,name,nkey,qty,unit,ttc,ht,vat,est,day,created_at,site,cat) VALUES(NULL,?,?,?,NULL,NULL,NULL,NULL,NULL,0,?,?,?,?)', [$r0['supplier'], 'DESPERADOS 5.9° BTE 33Cl', $nk, date('Y-m-d'), now(), $st, 'boissons']);
      $n++; }
    if ($n) { set_setting('name_override', json_encode($ov, JSON_UNESCAPED_UNICODE)); if ($n >= 2) set_setting('desperados_bte33_deux_1', '1'); }
  } catch (Throwable $e) {} }
  if (!setting('desperados_fusion_33_1')) { try { // demande d'Emmanuel (30/12) : fusion « DESPERADOS RED 5.9° BTE 33Cl » + « DESPERADOS RED 5.9 VP 33Cl » : on garde la ligne VP (factures, prix, comptage) sous le nom BTE ; la ligne ajoutée à la main est masquée, jamais supprimée
    $ov = json_decode((string)setting('name_override', ''), true) ?: []; $n = 0;
    foreach (['400', 'ldb'] as $st) {
      $a = row("SELECT supplier,nkey FROM inv_items WHERE site=? AND COALESCE(bad,0)=0 AND name='DESPERADOS RED 5.9 BTE 33Cl' ORDER BY id LIMIT 1", [$st]);
      $v = row("SELECT supplier,nkey FROM inv_items WHERE site=? AND COALESCE(bad,0)=0 AND LOWER(name) LIKE '%desperados%' AND (LOWER(name) LIKE '%vp%33%' OR LOWER(name) LIKE '%24x33%') ORDER BY id DESC LIMIT 1", [$st]);
      if (!$a || !$v) continue;
      $ov[$st . '|' . $v['supplier'] . '|' . $v['nkey']] = 'DESPERADOS RED 5.9° BTE 33Cl'; unset($ov[$st . '|' . $a['supplier'] . '|' . $a['nkey']]);
      q("UPDATE inv_items SET bad=1 WHERE site=? AND supplier=? AND nkey=? AND doc_id IS NULL", [$st, $a['supplier'], $a['nkey']]); $n++; }
    if ($n) { set_setting('name_override', json_encode($ov, JSON_UNESCAPED_UNICODE)); if ($n >= 2) set_setting('desperados_fusion_33_1', '1'); }
  } catch (Throwable $e) {} }
  if (!setting('mask_achat_divers_1')) { set_setting('mask_achat_divers_1', '1'); try { // clôture inventaire 400 (30/12) : la ligne « Achat divers légumes… » est une ligne de facture, pas un produit : masquée, jamais supprimée
    q("UPDATE inv_items SET bad=1 WHERE site='400' AND LOWER(name) LIKE 'achat divers l%gumes%'");
  } catch (Throwable $e) {} }
  if (!setting('mask_non_food_1')) { set_setting('mask_non_food_1', '1'); try { // demande d'Emmanuel (30/12) : articles qui ne sont pas de la marchandise (pneu 80/100 au 400, kit de rabaissement) masqués du tableau des prix et de l'inventaire, jamais supprimés
    q("UPDATE inv_items SET bad=1 WHERE site='400' AND LOWER(name) LIKE '%pneu%80/100%'"); q("UPDATE inv_items SET bad=1 WHERE LOWER(name) LIKE '%rabaissement%'");
  } catch (Throwable $e) {} }
  if (!setting('prix_site_fill')) { // les prix déjà lus sont rangés dans la pizzeria où la livraison a été photographiée
    set_setting('prix_site_fill', '1');
    try { db()->exec("UPDATE inv_docs SET site=(SELECT r.site FROM receptions r WHERE r.id=inv_docs.recep_id) WHERE site IS NULL AND recep_id IS NOT NULL"); db()->exec("UPDATE inv_items SET site=(SELECT d.site FROM inv_docs d WHERE d.id=inv_items.doc_id) WHERE site IS NULL"); } catch (Throwable $e) {}
  }
}

function price_key(string $s): string { // clé de rapprochement : sans accents/majuscules/ponctuation, nombres et unités normalisés, mots dans l'ordre alphabétique
  $s = mb_strtolower(trim($s));
  $s = strtr($s, ['à' => 'a', 'â' => 'a', 'ä' => 'a', 'é' => 'e', 'è' => 'e', 'ê' => 'e', 'ë' => 'e', 'î' => 'i', 'ï' => 'i', 'ô' => 'o', 'ö' => 'o', 'ù' => 'u', 'û' => 'u', 'ü' => 'u', 'ç' => 'c', 'œ' => 'oe']);
  $s = preg_replace('/(\d),(\d)/', '$1.$2', $s);
  $s = preg_replace('/(\d)\s*(kg|kilos?|g|gr|grammes?|l|litres?|cl|ml|pcs?|pieces?|x)\b/', '$1$2', $s);
  $s = preg_replace(['/\bkilos?\b/', '/\bgrammes?\b/', '/\bgr\b/', '/\blitres?\b/', '/\bpieces?\b/', '/\bpcs?\b/'], ['kg', 'g', 'g', 'l', 'pc', 'pc'], $s);
  $s = preg_replace('/[^a-z0-9.]+/', ' ', $s);
  $w = array_values(array_filter(explode(' ', trim((string)$s)), fn($x) => $x !== '' && !in_array($x, ['de', 'du', 'des', 'la', 'le', 'les', 'et', 'd', 'l', 'a', 'au', 'aux', 'en', 'x'], true)));
  sort($w);
  return mb_substr(implode(' ', $w), 0, 150);
}
function price_same(string $a, string $b): bool { // deux clés désignent-elles le même article ?
  if ($a === $b) return true; if ($a === '' || $b === '') return false;
  similar_text($a, $b, $pc); return $pc >= 86;
}
function price_supplier(string $name): string { // réutilise le fournisseur déjà connu s'il s'écrit presque pareil (METRO / Metro Cash & Carry)
  $tok = fn($x) => array_values(array_filter(explode(' ', price_key($x)), fn($w) => strlen($w) > 1 && !in_array($w, ['sas', 'sarl', 'sa', 'eurl', 'ets', 'sté', 'ste', 'reunion', 'cash', 'carry'], true)));
  $k = $tok($name); if (!$k) return $name;
  foreach (rows('SELECT DISTINCT supplier FROM inv_items UNION SELECT DISTINCT supplier FROM inv_docs WHERE supplier IS NOT NULL') as $r) {
    $e = $tok((string)$r['supplier']); if (!$e) continue;
    if (!array_diff($e, $k) || !array_diff($k, $e) || price_same(implode(' ', $e), implode(' ', $k))) return (string)$r['supplier'];
  }
  return $name;
}
function price_vat($v): ?float { // taux lu sur le document : 2,1 % et 8,5 % (arrondis si proches), tout autre taux indiqué est gardé tel quel ; rien d'indiqué = non connu
  if (!is_numeric($v)) return null; $v = (float)$v; if ($v < 0 || $v > 30) return null;
  if (abs($v - 2.1) < 0.15) return 2.1; if (abs($v - 8.5) < 0.15) return 8.5; return round($v, 2);
}

// Envoie les images/PDF à Gemini et renvoie le JSON lu : [tableau|null, erreur]
function invoice_prompt(string $focus = ''): string {
  $prompt = "Tu lis une facture ou un bon de livraison d'un fournisseur de pizzeria (La Réunion : TVA 8,5 % ou 2,1 %). "
    . "Réponds uniquement en JSON : {\"supplier\":\"nom du fournisseur\",\"date\":\"AAAA-MM-JJ ou null\",\"readable\":true|false (false si la photo est floue, coupée, trop sombre, de travers ou illisible au point de ne pas pouvoir lire les lignes),\"has_prices\":true|false,\"lines\":[{\"name\":\"désignation de l'article\",\"unit\":\"kg|pce|l|colis|carton|sac|barquette|autre\",\"price_ht\":prix HT tel que facturé pour UNE unité de vente ou null,\"price_ttc\":prix TTC tel que facturé ou null,\"price_per\":\"unit\" si le prix lu est DÉJÀ le prix d'un seul article (colonne PU, prix unitaire, prix au kg ou à la pièce) ou en cas de doute, \"pack\" seulement si le prix lu est clairement celui d'un lot entier de plusieurs articles,\"pack_qty\":nombre d'articles du lot SI price_per vaut pack (ex 6, 12, 24) sinon null,\"vat_rate\":taux de TVA de la ligne en % tel qu'indiqué (8.5, 2.1, ou un autre taux s'il est écrit) ou null si non indiqué,\"line_total_ht\":total HT de la ligne ou null,\"qty\":quantité commandée ou null,\"category\":\"boissons|frais|surgele|sec\"}]}. "
    . "Règles : donne le prix d'UNE unité de vente (pas le total de la ligne) ; si le prix concerne un pack de plusieurs articles, mets le prix du pack dans price_ht et le nombre d'articles dans pack_qty ; ne mélange pas les colonnes (sur un bon de livraison : « Prix unitaire » / PU = prix d'UNE pièce ou d'UN kg → price_ht ; « Prix H.T. » = TOTAL de la ligne = quantité × prix unitaire → line_total_ht, JAMAIS price_ht ; remplis toujours qty (colonne Pièces ou Quantité) et line_total_ht quand tu les vois, et vérifie que price_ht × qty = line_total_ht ; le nombre écrit dans le nom de l'article, comme X12 ou 4X2.5KG, n'est PAS la quantité commandée et ne doit pas servir à diviser le prix) ; recopie les désignations telles qu'écrites ; ignore transport, remises globales, consignes et totaux. Rayon (category) : boissons = sodas, eau, jus, bière, vin, boissons énergisantes ; frais = produits au froid positif (fromage, mozzarella, charcuterie, lardons, viande, volaille, crème, œufs, légumes et salades frais, pâte fraîche) ; surgele = produits congelés ou surgelés ; sec = épicerie sèche, conserves, farine, huile, sel, sucre, épices, emballages, cartons à pizza, produits d'entretien. Si le document n'a aucun prix, mets has_prices à false et lines à []. N'invente jamais : null si tu n'es pas sûr (surtout la TVA).";
  if ($focus !== '') $prompt .= " VÉRIFICATION CIBLÉE : relis avec une attention maximale la ligne de l'article « " . $focus . " » (et uniquement elle, mets-la seule dans lines). Regarde les en-têtes de colonnes : le prix lu est-il le prix d'UNE pièce (PU) ou celui d'un lot entier ? Contrôle que prix × quantité = total de la ligne. Ne devine pas.";
  return $prompt;
}
function gemini_invoice(array $files, string $focus = ''): array { // Gemini d'abord, Claude en renfort
  $r = setting('gemini_key', '') !== '' ? gemini_invoice_g($files, $focus) : [null, 'pas de clé Gemini'];
  if (setting('gemini_key', '') !== '') ai_track($r[0] !== null);
  if ($r[0] !== null || !claude_on()) return $r;
  $bl = claude_file_blocks($files); if (!$bl) return [null, 'document illisible']; $bl[] = ['type' => 'text', 'text' => invoice_prompt($focus)];
  [$t, $e] = claude_call($bl, 8000, 0.0, 90); $j = $t ? claude_json($t) : null;
  return ($j && isset($j['lines'])) ? [$j, ''] : [null, $r[1] . ' / ' . ($e ?: 'réponse Claude inattendue')];
}
function gemini_invoice_g(array $files, string $focus = ''): array {
  $key = setting('gemini_key', ''); if ($key === '' || !function_exists('curl_init')) return [null, 'pas de clé Gemini'];
  $prompt = invoice_prompt($focus);
  $parts = [['text' => $prompt]];
  foreach (array_slice($files, 0, 5) as $f) { $b = @file_get_contents($f['path']); if ($b === false) continue; $parts[] = ['inline_data' => ['mime_type' => $f['mime'], 'data' => base64_encode($b)]]; }
  if (count($parts) < 2) return [null, 'document illisible'];
  $gc = ['temperature' => 0, 'maxOutputTokens' => 16000, 'responseMimeType' => 'application/json'];
  $bodyPlain = json_encode(['contents' => [['role' => 'user', 'parts' => $parts]], 'generationConfig' => $gc]);
  $body = json_encode(['contents' => [['role' => 'user', 'parts' => $parts]], 'generationConfig' => $gc + ['thinkingConfig' => ['thinkingBudget' => 512]]]); // peu de « réflexion » : beaucoup plus rapide, assez pour relire les colonnes
  $models = array_filter([setting('gemini_model', '')]) ?: array_slice(gemini_models($key, true), 0, 2); // modèle complet d'abord (qualité), « lite » en secours
  if (!$models) return [null, 'aucun modèle Gemini disponible'];
  $err = '';
  foreach ($models as $model) {
    $urls = ['https://generativelanguage.googleapis.com/v1beta/models/' . $model . ':generateContent'];
    if (strncmp($key, 'AQ.', 3) === 0) $urls[] = 'https://aiplatform.googleapis.com/v1/publishers/google/models/' . $model . ':generateContent';
    foreach ($urls as $url) {
      for ($try = 0; $try < 2; $try++) {
      $ch = curl_init($url);
      curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_POSTFIELDS => $body, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 75, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'x-goog-api-key: ' . $key]]);
      $res = curl_exec($ch); $code = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE); curl_close($ch);
      if ($code === 400 && $body !== $bodyPlain) { $body = $bodyPlain; $try--; continue; } // ce modèle n'accepte pas le réglage de réflexion : on réessaie sans
      if ($try === 0 && in_array($code, [0, 429, 500, 502, 503, 504], true)) { sleep(4); continue; } // surcharge passagère : on réessaie une fois
      break; }
      $j = json_decode((string)$res, true);
      if ($code === 200 && isset($j['candidates'][0]['content']['parts'][0]['text'])) {
        $raw = trim((string)$j['candidates'][0]['content']['parts'][0]['text']); $raw = preg_replace('~^```(?:json)?\s*|\s*```$~', '', $raw);
        $t = json_decode($raw, true);
        if (is_array($t) && isset($t['lines'])) return [$t, ''];
        return [null, 'réponse inattendue de l\'IA' . (($j['candidates'][0]['finishReason'] ?? '') === 'MAX_TOKENS' ? ' (facture trop longue)' : '')];
      }
      $err = 'HTTP ' . $code . (isset($j['error']['message']) ? ' : ' . mb_substr((string)$j['error']['message'], 0, 120) : '');
      if (in_array($code, [401, 403], true)) continue;
      if ($code !== 404 && $code !== 400) return [null, $err];
      break;
    }
  }
  return [null, $err ?: 'échec'];
}

// Enregistre les lignes lues (HT, TVA, TTC, pack/unité), évite les doublons, compare avec le dernier prix connu, prévient en cas de hausse.
function price_cat_guess(string $name): string { // rayon probable d'après le nom (sinon « autre » = à classer à la main)
  $n = mb_strtolower($name);
  $has = fn(array $w) => (bool)array_filter($w, fn($x) => str_contains($n, $x));
  if ($has(['surgel', 'surg', 'congel', 'glace', 'nuggets', 'pané'])) return 'surgele';
  if (preg_match('/\d+\s?cl/', $n) || $has(['pokka', 'pellegrino', 'desperados', 'despe', 'coca', 'cola', 'fanta', 'sprite', 'oasis', 'monster', 'redbull', 'red bull', 'schweppes', 'perrier', 'evian', 'cristalline', 'eau ', 'jus', 'ice tea', 'icetea', 'lipton', 'orangina', 'limonade', 'soda', 'bière', 'biere', 'heineken', 'bourbon', 'dodo', 'vin ', 'rosé', 'rhum', 'boisson', 'energy', 'canette', 'sirop', 'cidre', 'badoit', 'vittel'])) return 'boissons';
  if ($has(['raclette', 'camaron', 'crevette', 'magret', 'canard', 'frites', 'baguette', 'mozza', 'fromage', 'emmental', 'chèvre', 'chevre', 'gorgonzola', 'parmesan', 'jambon', 'lardon', 'chorizo', 'saucisse', 'merguez', 'poulet', 'volaille', 'boeuf', 'bœuf', 'viande', 'porc', 'thon frais', 'saumon', 'crème', 'creme', 'beurre', 'lait', 'oeuf', 'œuf', 'yaourt', 'salade', 'tomate fra', 'oignon', 'poivron', 'champignon', 'légume', 'legume', 'basilic', 'ananas', 'frais', 'pâte à pizza', 'pate a pizza', 'pâton', 'paton', 'charcut', 'bacon', 'pepperoni'])) return 'frais';
  if ($has(['essuie', 'chili', 'chilli', 'piment', 'farine', 'sel', 'sucre', 'huile', 'olive', 'conserve', 'concass', 'sauce', 'ketchup', 'mayo', 'moutarde', 'épice', 'epice', 'origan', 'poivre', 'pâtes', 'pates', 'riz', 'carton', 'boîte', 'boite', 'sachet', 'sac ', 'serviette', 'gobelet', 'barquette', 'film', 'aluminium', 'papier', 'nettoy', 'détergent', 'lessive', 'javel', 'savon', 'éponge', 'eponge', 'gant', 'levure', 'vinaigre', 'câpre', 'capre', 'maïs', 'mais'])) return 'sec';
  return 'autre';
}
function price_store(int $docId, array $t, ?string $supplierHint = null, bool $quiet = false): array {
  ensure_prices();
  $site = (string)((row('SELECT site FROM inv_docs WHERE id=?', [$docId]) ?: [])['site'] ?? ''); // chaque pizzeria a ses propres prix
  $sup = trim((string)($t['supplier'] ?? '')) ?: (string)$supplierHint; $sup = mb_substr($sup !== '' ? $sup : 'Fournisseur inconnu', 0, 100); $sup = price_supplier($sup);
  $date = (isset($t['date']) && preg_match('/^\d{4}-\d{2}-\d{2}$/', (string)$t['date'])) ? $t['date'] : today();
  $known = rows("SELECT nkey,name,MAX(cat) cat FROM inv_items WHERE supplier=? AND COALESCE(site,'')=? GROUP BY nkey,name", [$sup, $site]);
  $n = 0; $hikes = []; $seen = [];
  foreach (array_slice((array)($t['lines'] ?? []), 0, 80) as $l) {
    $name = trim((string)($l['name'] ?? '')); if ($name === '' || mb_strlen($name) > 160) continue;
    $vat = price_vat($l['vat_rate'] ?? null);
    $num = fn($k) => isset($l[$k]) && is_numeric($l[$k]) && (float)$l[$k] > 0 ? (float)$l[$k] : null;
    $qty = $num('qty'); $packq = $num('pack_qty'); if ($packq !== null && ($packq < 2 || $packq > 1000)) $packq = null;
    if (($l['price_per'] ?? 'unit') !== 'pack') $packq = null; // prix déjà unitaire (ou doute) : on ne divise JAMAIS
    $sold = $num('price_ht'); $soldTtc = $num('price_ttc');
    $lt = $num('line_total_ht');
    if ($sold === null && $qty && $lt) $sold = $lt / $qty;
    elseif ($sold !== null && $qty && $lt && abs($sold * $qty - $lt) > 0.03 * $lt) { // prix × quantité ne retombe pas sur le total de la ligne : on se fie au total (plus sûr)
      if (abs($lt / $qty - $sold) > 0.0001) $sold = $lt / $qty; }
    if ($vat === null && $sold !== null && $soldTtc !== null && $sold > 0) { $rt = ($soldTtc / $sold - 1) * 100; $vat = abs($rt - 8.5) < 0.6 ? 8.5 : (abs($rt - 2.1) < 0.4 ? 2.1 : null); } // TVA déduite quand HT et TTC sont lus tous les deux
    if ($sold === null && $soldTtc !== null && $vat !== null) { $sold = $soldTtc / (1 + $vat / 100); }
    $ht = null; $ttc = null; $packHt = null; $packTtc = null;
    if ($sold !== null) { $packHt = $packq ? $sold : null; $ht = $packq ? $sold / $packq : $sold; if ($vat !== null) { $ttc = $ht * (1 + $vat / 100); $packTtc = $packq ? $sold * (1 + $vat / 100) : null; } }
    elseif ($soldTtc !== null) { $ttc = $packq ? $soldTtc / $packq : $soldTtc; $packTtc = $packq ? $soldTtc : null; } // seulement du TTC lu, HT et TVA inconnus
    else continue;
    $r2 = fn($x) => $x === null ? null : round($x, 2);
    $ht = $r2($ht); $ttc = $r2($ttc); $packHt = $r2($packHt); $packTtc = $r2($packTtc);
    $ref = $ht ?? $ttc; if ($ref === null || $ref <= 0 || $ref > 20000) continue;
    $nk = price_key($name); if ($nk === '') continue;
    $cat = in_array((string)($l['category'] ?? ''), ['boissons', 'frais', 'surgele', 'sec'], true) ? (string)$l['category'] : price_cat_guess($name);
    foreach ($known as $k0) if (price_same((string)$k0['nkey'], $nk)) { $nk = (string)$k0['nkey']; $name = (string)$k0['name']; if (!empty($k0['cat'])) $cat = (string)$k0['cat']; break; } // même article déjà connu : on le met à jour, jamais de doublon
    if (isset($seen[$nk])) continue; $seen[$nk] = 1; if (!array_filter($known, fn($k0) => $k0['nkey'] === $nk)) $known[] = ['nkey' => $nk, 'name' => $name];
    $prev = row("SELECT ht,ttc FROM inv_items WHERE supplier=? AND nkey=? AND COALESCE(site,'')=? AND COALESCE(bad,0)=0 ORDER BY day DESC, id DESC LIMIT 1", [$sup, $nk, $site]);
    // garde-fous contre les erreurs de lecture classiques (relevées sur les bons Frais import) :
    // 1) le « Prix H.T. » de la ligne (= quantité × prix unitaire) pris pour le prix d'UNE unité : 7,50 lu 30,00 pour 4 pièces
    // 2) un prix déjà unitaire divisé à tort par le nombre d'articles du nom (1,369 lu 0,11 à cause de « X12 »)
    if ($prev && $prev['ht'] !== null && (float)$prev['ht'] > 0 && $ht !== null && $ht > 0) {
      $p0 = (float)$prev['ht']; $rr = $ht / $p0; $kk = (int)round($rr);
      if (!$packq && $kk >= 2 && $kk <= 1000 && abs($rr - $kk) / $kk < 0.025 && (($qty && abs($qty - $kk) < 0.6) || ($lt && abs($ht - $lt) < 0.02) || $kk >= 5)) { $ht = round($ht / $kk, 2); $ttc = $vat !== null ? round($ht * (1 + $vat / 100), 2) : ($ttc !== null ? round($ttc / $kk, 2) : null); $packHt = null; $packTtc = null; }
      elseif ($packq && $packq >= 2 && $sold !== null && abs($sold - $p0) / $p0 < 0.03) { // le prix lu « du lot » est en fait le prix d'une pièce déjà connu : on ne divise pas
        $ht = round($sold, 2); $ttc = $vat !== null ? round($ht * (1 + $vat / 100), 2) : ($soldTtc !== null ? round($soldTtc, 2) : null); $packHt = null; $packTtc = null; $packq = null; }
    }
    $unit = mb_substr(trim((string)($l['unit'] ?? '')), 0, 20) ?: null;
    $dupe = false; foreach (rows("SELECT ht,ttc FROM inv_items WHERE supplier=? AND nkey=? AND day=? AND COALESCE(site,'')=?", [$sup, $nk, $date, $site]) as $o) { if (($o['ht'] === null ? null : round((float)$o['ht'], 2)) === $ht && ($o['ttc'] === null ? null : round((float)$o['ttc'], 2)) === $ttc) { $dupe = true; break; } }
    if ($dupe) continue; // même ligne déjà enregistrée (document relu) : pas de doublon
    q('INSERT INTO inv_items(doc_id,supplier,name,nkey,qty,unit,ttc,vat,est,day,created_at,ht,pack_ht,pack_qty,pack_ttc,site,cat) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)', [$docId, $sup, mb_substr($name, 0, 160), $nk, $qty, $unit, $ttc, $vat, 0, $date, now(), $ht, $packHt, $packq, $packTtc, $site !== '' ? $site : null, $cat]);
    $n++;
    if ($prev) { $a = ($ht !== null && $prev['ht'] !== null) ? [(float)$prev['ht'], $ht] : (($ttc !== null && $prev['ttc'] !== null) ? [(float)$prev['ttc'], $ttc] : null);
      if ($a && $a[1] > $a[0] + 0.004) $hikes[] = ['name' => $name, 'from' => $a[0], 'to' => $a[1], 'pct' => ($a[1] / $a[0] - 1) * 100, 'ht' => $ht !== null && $prev['ht'] !== null]; }
  }
  q('UPDATE inv_docs SET supplier=?, doc_date=?, status=?, note=? WHERE id=?', [$sup, $date, $n ? 'ok' : 'noprice', $n ? null : 'aucun prix lu', $docId]);
  if ($hikes && !$quiet) { // $quiet : ancien bon relu en rattrapage → pas de notification
    usort($hikes, fn($a, $b) => $b['pct'] <=> $a['pct']);
    $f = fn($x) => number_format($x, 2, ',', '') . ' €';
    $lines = array_map(fn($h) => $h['name'] . ' ' . $f($h['from']) . ' → ' . $f($h['to']) . ($h['ht'] ? ' HT' : ' TTC') . ' (+' . number_format($h['pct'], 1, ',', '') . ' %)', array_slice($hikes, 0, 3));
    global $SITES; $sn = $site !== '' ? ' · ' . ($SITES[$site]['name'] ?? $site) : '';
    push_roles(['admin'], '📈 Hausse de prix · ' . $sup . $sn, implode(' · ', $lines) . (count($hikes) > 3 ? ' · +' . (count($hikes) - 3) . ' autre(s)' : ''), '/admin.html#prix', 'latest_push');
  }
  return ['items' => $n, 'hikes' => count($hikes), 'supplier' => $sup];
}

function price_files_from_names(string $csv): array { // photos du dossier photos/ → pour Gemini
  $out = [];
  foreach (explode(',', $csv) as $f) { $f = trim($f);
    if (preg_match('~^invoices/[A-Za-z0-9_-]+\.pdf$~', $f) && is_file(DATA_DIR . '/' . $f)) { $out[] = ['path' => DATA_DIR . '/' . $f, 'mime' => 'application/pdf']; continue; } if (preg_match('~^[0-9]{4}-[0-9]{2}/[A-Za-z0-9_]+\.jpg$~', $f) && is_file(DATA_DIR . '/photos/' . $f)) $out[] = ['path' => DATA_DIR . '/photos/' . $f, 'mime' => 'image/jpeg']; }
  return $out;
}

// Passage automatique (cron) : lit tous les bons de livraison pas encore traités, du plus ancien au plus récent (2 par passage au plus).
// Les anciens (plus de 3 jours) sont lus sans notification, pour ne pas inonder le gérant de vieilles hausses.
function prices_process_pending(int $max = 2): array {
  ensure_prices(); ensure_recep();
  if (!ai_on() || setting('prices_auto', '1') === '0') return [];
  if (time() - (int)setting('prices_lock', '0') < 100) return []; // une lecture est déjà en cours : pas de double lecture
  set_setting('prices_lock', (string)time());
  $recent = date('Y-m-d', time() - 3 * 86400); $log = [];
  $todo = rows("SELECT r.id,r.supplier,r.photo,r.day,r.site FROM receptions r WHERE r.photo IS NOT NULL AND r.photo<>'' AND NOT EXISTS (SELECT 1 FROM inv_docs d WHERE d.recep_id=r.id AND (d.status<>'todo' OR d.tries>=3)) ORDER BY r.day, r.id LIMIT " . max(1, min(4, $max)));
  foreach ($todo as $r) {
    $d = row('SELECT id,tries,note FROM inv_docs WHERE recep_id=?', [$r['id']]);
    if (!$d) { q("INSERT INTO inv_docs(src,recep_id,supplier,photo,status,tries,created_at,site) VALUES('recep',?,?,?,'todo',0,?,?)", [$r['id'], $r['supplier'], $r['photo'], now(), $r['site']]); $d = ['id' => (int)db()->lastInsertId(), 'tries' => 0]; }
    [$t, $err] = gemini_invoice(price_files_from_names((string)$r['photo']));
    if ($t === null) { q('UPDATE inv_docs SET tries=tries+1, note=? WHERE id=?', [mb_substr($err, 0, 190), $d['id']]); if ((int)$d['tries'] + 1 >= 3) { q("UPDATE inv_docs SET status='error' WHERE id=?", [$d['id']]); } $log[] = 'recep ' . $r['id'] . ' : ' . $err; continue; }
    if (($t['readable'] ?? true) === false) { q("UPDATE inv_docs SET status='error', note='photo illisible' WHERE id=?", [$d['id']]); $log[] = 'recep ' . $r['id'] . ' : illisible'; continue; }
    $s = price_store((int)$d['id'], $t, (string)$r['supplier'], (string)$r['day'] < $recent || (($d['note'] ?? '') === 'reread')); $log[] = 'recep ' . $r['id'] . ' : ' . $s['items'] . ' prix';
  }
  // documents ajoutés à la main dont la lecture a été coupée (page quittée) : on les relit
  $man = rows("SELECT id,supplier,photo,tries FROM inv_docs WHERE src='manual' AND status='todo' AND tries<3 AND photo IS NOT NULL AND photo<>'' AND created_at<? ORDER BY id LIMIT 1", [date('Y-m-d H:i:s', time() - 120)]);
  foreach ($man as $d) {
    q('UPDATE inv_docs SET tries=tries+1 WHERE id=?', [$d['id']]);
    [$t, $err] = gemini_invoice(price_files_from_names((string)$d['photo']));
    if ($t === null) { q('UPDATE inv_docs SET note=? WHERE id=?', [mb_substr($err, 0, 190), $d['id']]); if ((int)$d['tries'] + 1 >= 3) q("UPDATE inv_docs SET status='error' WHERE id=?", [$d['id']]); $log[] = 'manuel ' . $d['id'] . ' : ' . $err; continue; }
    $s = price_store((int)$d['id'], $t, (string)$d['supplier'], true); $log[] = 'manuel ' . $d['id'] . ' : ' . $s['items'] . ' prix';
  }
  set_setting('prices_lock', '0');
  return $log;
}

function price_list(string $site): array { // tableau des prix d'UNE pizzeria ('none' = lignes pas encore classées)
  ensure_prices();
  $w = $site === 'none' ? "(site IS NULL OR site='')" : 'site=?';
  $all = rows('SELECT id,supplier,name,nkey,ht,vat,ttc,pack_ht,pack_qty,pack_ttc,unit,day,cat FROM inv_items WHERE COALESCE(bad,0)=0 AND ' . $w . ' ORDER BY day, id', $site === 'none' ? [] : [$site]); $g = [];
  foreach ($all as $r) { $k = $r['supplier'] . '|' . $r['nkey']; $g[$k]['h'][] = [$r['day'], $r['ht'] !== null ? (float)$r['ht'] : null, $r['ttc'] !== null ? (float)$r['ttc'] : null]; $g[$k]['last'] = $r; }
  $out = [];
  foreach ($g as $x) { $l = $x['last']; $h = $x['h']; $n = count($h); $useHt = $l['ht'] !== null; $cur = $useHt ? $h[$n - 1][1] : $h[$n - 1][2]; $prev = $n > 1 ? $h[$n - 2][$useHt ? 1 : 2] : null;
    $f = fn($v) => $v === null ? null : (float)$v;
    $out[] = ['id' => (int)$l['id'], 'supplier' => $l['supplier'], 'name' => $l['name'], 'nkey' => $l['nkey'], 'ht' => $f($l['ht']), 'vat' => $f($l['vat']), 'ttc' => $f($l['ttc']), 'pack_ht' => $f($l['pack_ht']), 'pack_qty' => $f($l['pack_qty']), 'pack_ttc' => $f($l['pack_ttc']), 'unit' => $l['unit'], 'day' => $l['day'], 'cat' => $l['cat'] ?: 'autre',
      'pct' => ($prev && $cur) ? round(($cur / $prev - 1) * 100, 1) : null, 'hist' => array_map(fn($z) => [$z[0], $z[1] ?? $z[2]], array_slice($h, -8))]; }
  $ov = json_decode((string)setting('name_override', ''), true) ?: []; // noms d'affichage choisis par Emmanuel (la clé de rapprochement ne change pas, donc les futures factures continuent de tomber sur le même article)
  if ($ov) foreach ($out as &$o0) { $kk = $site . '|' . $o0['supplier'] . '|' . $o0['nkey']; if (isset($ov[$kk])) $o0['name'] = $ov[$kk]; } unset($o0);
  usort($out, fn($a, $b) => strcmp(price_key($a['name']), price_key($b['name'])));
  return $out;
}
