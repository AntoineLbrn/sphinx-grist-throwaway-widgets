# data-agenda-form

Widget Grist Custom (jetable, « throwaway ») : **formulaire ergonomique de saisie
des événements de la table `DATA_AGENDA`** (projet SPHINX).

Corrige les défauts du formulaire/vue par défaut de Grist :
sélecteur de dates digne de ce nom (presets, « toute la journée »), feedback réel
(aperçu live, bandeau de succès, liste des ajouts de la session), vue liste
(recherche, filtres, détail) à la place de la vue tableau.

## Utilisation

1. Dans Grist SPHINX, ajouter une **page** → **Widget custom** avec cette URL :
   `https://antoinelbrn.github.io/sphinx-grist-throwaway-widgets/data-agenda-form/`
2. Aucune configuration ni mapping de colonnes n'est nécessaire : le widget lit et
   écrit directement la table `DATA_AGENDA` via l'API Grist (accès requis : `full`).
3. Les listes Programme / Projet / Institutions sont alimentées depuis les tables
   `PROGRAMME`, `DATA_PROJET`, `STRUCTURE` (colonne de libellé détectée
   automatiquement). Si l'accès à ces tables est restreint, le widget bascule sur
   des champs de saisie libre (valeurs non liées à la référence, signalées à l'écran).

## Fonctionnalités

- **Dates** : champs `datetime-local` début/fin ; presets « Aujourd'hui »,
  « Demain », « +1 j », « Fin = début + 2 h », « Effacer fin » ; checkbox
  « Toute la journée » (minuit local) ; aperçu formaté en français.
- **Feedback** : carte aperçu live (titre, date FR, lieu, badge type) mise à jour à
  chaque saisie ; bandeau de succès + carte détaillée + « Ajouter un autre » ;
  erreurs sans perte de saisie.
- **Anti-doublons** : alerte avant création si un record existe avec le même
  `debut` + `intitule_titre` (clef d'upsert de `extract-data-agenda`), confirmation
  « Ajouter quand même ? ».
- **Vue liste** : recherche plein texte, filtres par type (puce) et par programme,
  tri par date, événements « À VENIR » mis en avant, compteur ; clic → détail ;
  boutons **Modifier** / **Supprimer** (suppression via
  `applyUserActions [["BulkRemoveRecord", ...]]`, contournement documenté du 400
  AssertionError de l'endpoint `/records/delete`).
- **Mode démo** : ouvert hors Grist, le widget affiche des données fictives et
  simule les écritures (log console) pour debug local.

## Détails techniques

- JS vanilla, aucune dépendance de build ; `grist-plugin-api.js` chargé depuis
  `https://docs.getgrist.com/grist-plugin-api.js`.
- Écriture : `grist.docApi.addRecord` / `updateRecord` (repli
  `applyUserActions [["AddRecord"/"UpdateRecord", ...]]`).
- Références multiples : encodage GristObjCode **à plat** `["L", id1, id2]`
  (jamais `[ids]` ni `["L",[ids]]`) — cf. note 2026-12-15, point 1.
- Dates `DateTime:Europe/Paris` : secondes UTC ; `new Date("YYYY-MM-DDTHH:mm")`
  (heure locale) → `Math.floor(d.getTime()/1000)`.
- Table cible : détectée via `grist.selectedTable` validée par le schéma
  (colonnes `debut` + `intitule_titre`), sinon constante `DATA_AGENDA`.
