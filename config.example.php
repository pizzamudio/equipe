<?php
// Réglages secrets (mot de passe base, e-mail, code cron) : écrits automatiquement par install.php dans data/config.local.php
if (is_file(__DIR__ . '/data/config.local.php')) require __DIR__ . '/data/config.local.php';
function d(string $k, $v) { if (!defined($k)) define($k, $v); }

d('DB_DSN',  getenv('EQUIPE_DSN')  ?: 'mysql:host=xahzckrequipe.mysql.db;dbname=xahzckrequipe;charset=utf8mb4');
d('DB_USER', getenv('EQUIPE_USER') ?: 'xahzckrequipe');
d('DB_PASS', getenv('EQUIPE_PASS') ?: '');
d('OWNER_MAIL', '');
d('CRON_KEY', bin2hex(random_bytes(16))); // remplacé à l'installation

d('BASE_URL',   'https://equipe.pizzamudio.re');
d('MAIL_FROM',  'equipe@pizzamudio.re');
d('INSTALL_KEY','CHANGEZ-MOI'); // code à mettre dans l'adresse d'installation

// Notifications push (clés déjà générées, ne pas changer)
d('VAPID_PUBLIC',  'BBHgIck40mXe6NLR-pNUSR_wxjOx0RxrGu5aubrRFeBoU6RHegDb9V1wYuYDL6IkeYQGtueuLe8iXOB1MKFYM3s');
d('VAPID_PRIVATE', 'CLE-PRIVEE');

d('DATA_DIR', __DIR__ . '/data');
d('PHOTO_DAYS', 40);

$SITES = [
  '400' => ['name' => 'PIZZA MUDIO 400', 'place' => 'Le Tampon'],
  'ldb' => ['name' => 'PIZZA MUDIO LDB', 'place' => 'Ligne des Bambous · Saint-Pierre'],
];
