# 👶 CompteurMahautamour — Garde de bébé

Application web installable (PWA) pour compter les heures de garde du bébé
entre **Lulu** et **Jé**. Données partagées en temps réel via Firebase
(Firestore), accès réservé à leurs deux comptes Google.

## Fonctionnalités

- Connexion avec Google, choix du prénom (Lulu ou Jé) à la première visite.
- Gros boutons « Lulu garde le bébé » / « Jé garde le bébé » / « L'autre est rentré ».
- Solde en clair (« Jé a 2 h 30 d'avance »).
- Note facultative à l'arrêt (Sport, Sommeil, Travail, Autre, catégories personnalisées).
- Historique avec ajout, modification et suppression.
- Statistiques par catégorie et par personne, par semaine, par mois et au total.
- Fonctionne hors ligne (service worker + cache Firestore persistant) et se
  synchronise à la reconnexion. Le chrono reste juste même si l'appli est
  fermée : le temps est calculé à partir de l'heure de début enregistrée.

## Configuration

Les clés Firebase sont dans `js/firebase-config.js` (visibles par design,
la sécurité est assurée par les règles Firestore).

## Déploiement

Le site est servi par **GitHub Pages** depuis la branche `main`.

Après modification du code, la mise en ligne se fait automatiquement en
poussant sur `main` (compter 1 à 2 minutes).

## Base de données (Firebase)

- **Authentication** : fournisseur Google activé.
- **Firestore** : mode production.
  - `users/{uid}` : `{ name: "Lulu" | "Jé", email }`
  - `sessions/{id}` : `{ person, start (ms), end (ms|null), activity, createdBy }`
  - `meta/categories` : `{ list: ["..."] }` (catégories personnalisées)
- Les règles de sécurité à coller dans la console Firebase sont dans
  `firestore.rules`.

## Domaines autorisés

Dans Firebase Console → Authentication → Settings → Authorized domains,
le domaine `luche701.github.io` doit être présent.
