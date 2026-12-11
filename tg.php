<?php
// Reçoit les clics Telegram (Valider / Refuser une photo) et les « Démarrer ». Appelé uniquement par Telegram.
require __DIR__ . '/lib.php';
header('Content-Type: application/json');
$sec = setting('tg_secret', '');
if ($sec === '' || !hash_equals($sec, $_SERVER['HTTP_X_TELEGRAM_BOT_API_SECRET_TOKEN'] ?? '')) { http_response_code(403); exit('{}'); }
$up = json_decode((string)file_get_contents('php://input'), true);
if (!is_array($up)) exit('{}');
try {
  // quelqu'un appuie sur Démarrer : on retient son nom pour pouvoir le relier depuis Réglages
  $m = $up['message'] ?? null;
  if ($m && ($m['chat']['type'] ?? '') === 'private') {
    $seen = (array)json_decode(setting('tg_seen', '{}'), true);
    $seen[(string)$m['chat']['id']] = trim(($m['chat']['first_name'] ?? '') . ' ' . ($m['chat']['last_name'] ?? ''));
    set_setting('tg_seen', json_encode($seen, JSON_UNESCAPED_UNICODE));
  }
  $gc = $up['message']['chat'] ?? ($up['my_chat_member']['chat'] ?? null); // un groupe où le robot a été ajouté ou où quelqu'un écrit
  if ($gc && in_array($gc['type'] ?? '', ['group', 'supergroup'], true)) {
    $gs = (array)json_decode(setting('tg_groups', '{}'), true); $gs[(string)$gc['id']] = (string)($gc['title'] ?? 'Groupe');
    set_setting('tg_groups', json_encode($gs, JSON_UNESCAPED_UNICODE));
  }
  $cb = $up['callback_query'] ?? null;
  if ($cb && preg_match('~^v:(ok|b|c|d):(\d+)$~', (string)($cb['data'] ?? ''), $x)) {
    $from = (string)($cb['from']['id'] ?? '');
    $who = null;
    foreach (rows("SELECT id,name,role FROM users WHERE active=1 AND role IN ('admin','manager')") as $us) if ($from !== '' && setting('tg_chat_' . $us['id'], '') === $from) $who = $us;
    $answer = function (string $t) use ($cb) { tg_call('answerCallbackQuery', ['callback_query_id' => $cb['id'], 'text' => $t]); };
    $chat = $cb['message']['chat']['id'] ?? null; $mid = $cb['message']['message_id'] ?? null; $isPhoto = !empty($cb['message']['photo']);
    $mark = function (string $t) use ($chat, $mid, $isPhoto) {
      if (!$chat || !$mid) return;
      tg_call($isPhoto ? 'editMessageCaption' : 'editMessageText', array_merge(['chat_id' => $chat, 'message_id' => $mid, 'reply_markup' => json_encode(['inline_keyboard' => []])], $isPhoto ? ['caption' => $t] : ['text' => $t]));
    };
    if (!$who) { $answer('Ton Telegram n\'est pas relié à un compte.'); exit('{}'); }
    ensure_ai_cols();
    $r = row("SELECT * FROM photo_rv WHERE id=? AND status='pending'", [(int)$x[2]]);
    if (!$r) { $answer('Déjà traité.'); $mark('✔️ Déjà traité.'); exit('{}'); }
    if ($who['role'] !== 'admin' && (int)$r['asked_to'] !== (int)$who['id']) { $answer('Cette demande est adressée à quelqu\'un d\'autre.'); exit('{}'); }
    $reasons = ['b' => 'Photo floue, reprends-la.', 'c' => 'Photo mal cadrée, reprends-la.', 'd' => 'La tâche n\'est pas faite, refais-la.'];
    $ok = $x[1] === 'ok';
    verif_apply($r, $who['name'], $ok, $ok ? '' : $reasons[$x[1]]);
    $answer($ok ? 'Validée ✓' : 'Refusée');
    $mark(($ok ? '✅ Validée par ' : '❌ Refusée par ') . explode(' ', $who['name'])[0] . ' : « ' . $r['task_title'] . ' » (' . $r['user_name'] . ')');
  }
} catch (Throwable $e) {}
echo '{}';
