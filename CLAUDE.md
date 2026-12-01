# Appli équipe PIZZA MUDIO (equipe.pizzamudio.re)

Appli web PHP 8 / MySQL (hébergée chez OVH, **pas de SSH**) pour l'HACCP, le nettoyage et la fermeture des pizzerias
PIZZA MUDIO 400 (Le Tampon) et PIZZA MUDIO LDB (Ligne des Bambous), La Réunion. Propriétaire : Emmanuel Grech (français, UTC+4, Mac/iPhone).
Réponds toujours en français, simplement, sans jargon.

## Règles à ne jamais casser
- Comptes sur invitation uniquement.
- Employés : accès limités aux heures de service (lun–ven 10:30–14:00 et 17:30–22:30, sam 17:30–22:00, dim fermé, +30 min de grâce). Admin et Responsable (Jérôme, rôle manager) toujours autorisés.
- Alertes réservées au propriétaire ; notifications obligatoires ; « Rester connecté » ; photo par tâche ; limites de température ; look de marque Pizza Mudio.
- Photos refusées par l'IA : pas de « garder quand même ». L'employé choisit Jérôme ou Emmanuel, qui valide ou refuse (avec raison) depuis la notification. Jérôme ne voit que 24 h d'historique, l'admin voit tout.
- Je ne saisis jamais de mot de passe, code ou clé : Emmanuel se connecte lui-même (OVH, Google, cron-job.org, admin).
- **Ne jamais supprimer ou remplacer une option déjà demandée sans prévenir Emmanuel avant** (dire clairement « ça va retirer X »). Avant de déployer, vérifier avec `git diff` qu'aucune fonction existante n'a disparu par accident.
- Après chaque nouveauté, vérifier en local, puis déployer et contrôler.

## Structure
- `api.php` (routes `?a=...`), `lib.php` (outils : accès, notifications, Gemini), `cron.php` (alertes, purge).
- `assets/app.js` (écran employé), `assets/admin.js` (admin), `assets/style.css`. Mode essai : `demoApi` / `DM` dans app.js.
- Versions des fichiers : `app.js?v=N`, `admin.js?v=N`, `style.css?v=N` dans index.html / admin.html. Les incrémenter à chaque changement.
- Rôles : admin, manager, staff. « Voir comme » = `$_SESSION['as']`, lecture seule.
- IA : Google Gemini (gratuit), clé dans Réglages ; plafond 10 requêtes/min ; en cas d'échec la photo passe.

## Tests en local
```
export EQUIPE_DSN=sqlite:/tmp/p.db   # toujours avant tout php utilisant config.php
php -S 127.0.0.1:8200                # requêtes avec l'en-tête X-EQ: 1
```
`/home/claude/equipe` contient le config.php local ; garder les deux dossiers synchronisés.

## Déploiement
1. Copier dans le dépôt cloné, commit + push.
2. Attendre ~60 s, puis dans le navigateur sur equipe.pizzamudio.re : `fetch('/api.php?a=update_run', {method:'POST', headers:{'X-EQ':'1','Content-Type':'application/json'}})`.
3. Vérifier avec `state` (`ver`, `aver`). Le client se recharge seul quand il est inactif.

## À faire / en cours
- Écran Service de plus en plus épuré quand les tâches sont faites (message du jour puis « En direct » repliés, tâches faites retirées, flamme du logo qui se remplit, écran final « Service terminé, bravo ! »). **Toujours garder un bouton « Aider un collègue »** (tâches restantes des autres) visible.
- **En attente (besoin du Mac connecté) :** pizzeria 400, tâche du lavage du micro-ondes : ajouter dans « Infos » « Il faut d'abord enlever la caisse posée au-dessus du micro-ondes pour pouvoir le nettoyer. » (via la gestion des tâches, route admin existante).
- E-mail d'alerte au gérant : supprimer ou non ? (question posée à Emmanuel). Mot de passe d'application Gmail à refaire par lui.
- Questions ouvertes pour Emmanuel : doublon Valentin (id 11 ou 15), limite congélateur −17 ou −16, Anthony Chevalier sans notifications, Yusha/Kilian connexion, Ryhan sans compte, Endy Morel (besoin d'un e-mail).
- Non vérifié sur de vrais téléphones : verdicts IA, notifications de vérification, écran de démarrage, « Voir comme » en horaire fermé.
