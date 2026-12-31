# ʻOhipa

Les offres d'emploi de Polynésie française, et d'elle seule, réunies sur une page : Pays, communes, État et privé, de la plus récente à la plus ancienne.

*ʻOhipa* veut dire « travail » en tahitien. Le logo est une herminette, l'outil des artisans polynésiens.

ʻOhipa ne postule jamais à votre place. Le bouton « Postuler » vous mène au bon endroit : le site de l'offre, ou un e-mail prêt à relire dans votre messagerie. C'est vous qui joignez le CV et envoyez.

## Lancer

Double-cliquez sur `Lancer Ohipa.cmd`. La page s'ouvre sur http://localhost:4181. Laissez la fenêtre noire ouverte : la fermer arrête ʻOhipa.

Seul prérequis : Node.js 22.19 ou plus récent. Rien d'autre à installer. ʻOhipa et Ve’a peuvent tourner en même temps.

Au tout premier lancement, comptez une à deux minutes pour que la liste soit complète.

## Utiliser

- **Lire une offre** : cliquez sur son titre, elle s'ouvre à droite, fiche PDF comprise. Flèches gauche et droite pour passer à la suivante, Échap pour fermer. Ctrl + clic ouvre directement le site d'origine.
- **Postuler** : si l'annonce donne une adresse pour les candidatures, le bouton prépare un e-mail (destinataire, objet, référence, texte de départ). L'adresse est aussi affichée : un clic la copie. Sinon, le bouton ouvre l'offre sur son site, ou la fiche PDF, qui indique comment candidater.
- **Mon profil** : vos métiers, lieux et contrats. Le tri « Proches de mon profil » place en tête les offres qui y correspondent ou qui contiennent un mot suivi. Un lieu ou un contrat que l'offre ne précise pas ne l'écarte pas.
- **À saisir bientôt** : sans offre ouverte, la partie droite montre les candidatures qui ferment dans les trois semaines.
- **Métier, Île, Contrat** : les filtres se combinent. Le nombre d'offres est indiqué à côté de chaque choix.
- **Trier** : « Plus récentes » ou « Date limite proche ».
- **Date limite en orange** : il reste 7 jours ou moins.
- **Offres closes** : masquées par défaut. L'interrupteur montre celles dont la date limite est passée ou que le site a retirées, pendant 30 jours.
- **Mots suivis** : une vue qui réunit les offres contenant vos mots (métier, employeur, île…).
- **Marque-page** : garde une offre dans « Enregistrées », même après son retrait du site. Un bouton copie la liste pour un e-mail.
- **Non lues** : cache ce que vous avez déjà ouvert. La double coche marque toute la liste comme lue.
- **Recherche** : la touche `/` y place le curseur.
- **Sources** : masquer une source, voir son nombre d'offres ou la raison d'une panne.

Actualisation toutes les 30 minutes tant que ʻOhipa tourne.

## Installer comme une application

ʻOhipa peut avoir son icône et sa propre fenêtre, sur ordinateur comme sur téléphone.

- **Chrome, Edge** : bouton « Installer » en haut de la page.
- **iPhone, iPad** : dans Safari, Partager, puis « Sur l'écran d'accueil ».

Sans connexion, l'application montre la dernière liste reçue et le texte des 100 dernières offres ouvertes. Les fiches PDF demandent une connexion.

Sur votre poste, l'application installée ne remplace pas `Lancer Ohipa.cmd` : sans lui, les offres ne se mettent plus à jour.

## Recevoir des notifications

Dans « Mon profil », activez « Me prévenir », puis vérifiez avec « Envoyer un essai ». À faire sur chaque appareil. Vous êtes prévenu, même quand la page est fermée :

- des **nouvelles offres** pour votre profil et vos mots suivis, regroupées, au plus une fois toutes les trois heures ;
- des **dates limites** de vos offres enregistrées, trois jours avant puis la veille.

Rien ne part entre 20 h et 7 h, heure de Tahiti.

- **iPhone, iPad** : installez d'abord ʻOhipa sur l'écran d'accueil et ouvrez-le depuis son icône.
- **Adresse partagée** : elle doit être en `https://`.
- **Sur votre poste** : `Lancer Ohipa.cmd` doit tourner, et le navigateur aussi.

## Ce que valent les informations

- **Un champ absent n'est jamais deviné.** « Non précisée par la source » veut dire que le site ne donne pas de date limite. C'est le cas de toutes les offres d'Aravihi, qui n'indique que la date de vacance du poste.
- **Dates** : « Publiée le » vient du site. « Fiche datée du » est la date du fichier PDF. « Repérée le » est le jour où ʻOhipa a vu l'offre pour la première fois, faute de mieux.
- **Date limite, île et contrat** sont parfois lus dans le texte de l'offre. Vérifiez-les sur la fiche avant de postuler.
- **Métier** : déduit des mots du titre, donc parfois approximatif.
- **Polynésie Intérim** remet chaque jour ses annonces à la date du jour : ʻOhipa garde la plus ancienne date qu'il a vue.
- **France Travail** ne donne qu'un extrait : le texte complet est chez le partenaire.

## Sources lues

| Secteur | Sources |
|---|---|
| Pays | Aravihi (180 derniers jours), hôpital du Taaone, concours du Pays, ISPF, OPT |
| Communes | Centre de gestion et de formation (CGF) |
| État | Choisir le service public, haut-commissariat, université, vice-rectorat |
| Privé | France Travail (site officiel, employeurs privés), groupe Wane (Opus), groupe Sin Tung Hing (Areiti), Banque SOCREDO, Polynésie Intérim, PRO-Intérim & PROfiles, PetitesAnnonces.pf |

## Ce qui manque

ʻOhipa ne contourne aucune protection. Ces sites sont à consulter à part ; leurs liens sont en bas du panneau **Sources**.

- **SEFI** : le service de l'emploi du Pays interdit la lecture automatique de ses offres. C'est le manque le plus important, car il réunit beaucoup d'offres privées. Seule une autorisation du SEFI permettrait de l'ajouter.
- **TahitiWork, Puublik** : bloqués par le filtrage du réseau de l'entreprise.
- **Jooble, Indeed** : refusent la lecture automatique (contrôle anti-robot ou conditions d'utilisation).
- **Banque de Tahiti** : site en erreur lors de la vérification (décembre 2026).
- **Port autonome, Office de l'habitat, TEP** : aucune offre affichée ce jour-là, donc rien à lire ni à vérifier.
- **Vodafone, concours des communes, enseignants du Pays (DGEE)** : pas de liste exploitable.

## Vos données et le partage

- **Offres enregistrées, mots suivis, profil, réglages** : dans votre navigateur. Personne d'autre ne les voit, même si ʻOhipa est partagé. Ils ne suivent pas d'un ordinateur ou d'un navigateur à l'autre, et effacer les données du site les efface.
- **Si vous activez les notifications**, le serveur ʻOhipa garde pour cet appareil une copie de votre profil, de vos mots suivis, de vos sources masquées et de la liste de vos offres enregistrées, sans nom ni e-mail (`donnees/abonnes.json`). Les désactiver efface cette copie. Les messages passent, chiffrés, par le service du navigateur (Google, Microsoft, Mozilla ou Apple).
- Une offre enregistrée reste dans votre liste, avec son lien. Son texte complet n'est plus lisible ici quand ʻOhipa l'a oubliée.
- Venant d'une version plus ancienne, le contenu de `donnees/perso.json` est repris au premier lancement.
- `donnees/offres.json` : les offres lues. Se reconstruit tout seul.
- `donnees/cles-push.json` : la clé secrète qui signe les notifications. À ne pas partager. Si elle est perdue, chaque appareil se réabonne à sa prochaine visite.

Pour donner ʻOhipa à un collègue, envoyez le dossier en ZIP **sans le sous-dossier `donnees`**. Le reste ne contient rien de personnel.

## Héberger pour plusieurs personnes

Le `Dockerfile` fourni lance ʻOhipa sur un serveur :

```sh
docker build -t ohipa .
docker run -d -p 4181:4181 -v ohipa-donnees:/app/donnees -e HOTES_AUTORISES=ohipa.exemple.pf ohipa
```

- `HOTES_AUTORISES` : l'adresse tapée par les visiteurs, avec le port s'il y en a un (`serveur:4181`). Plusieurs adresses se séparent par des virgules. Sans elle, la page répond « Hôte refusé ».
- **HTTPS est nécessaire** pour installer l'application, la consulter hors ligne et recevoir des notifications. En `http://`, ʻOhipa marche, mais sans ces trois fonctions.
- **Gardez le volume `ohipa-donnees`** d'une version à l'autre : il contient les abonnements aux notifications.
- Le serveur doit pouvoir joindre en HTTPS `fcm.googleapis.com`, `*.push.services.mozilla.com`, `*.notify.windows.com` et `*.push.apple.com`.
- ʻOhipa n'a pas de mot de passe : toute personne qui atteint l'adresse peut consulter les offres.

## Ajouter une source

Pour un site qui publie ses offres dans un flux RSS, ajoutez une ligne dans `sources.json`, puis relancez :

```json
{ "id": "mon-id", "nom": "Nom affiché", "secteur": "prive", "officiel": false, "type": "flux-texte", "jours": 90, "url": "https://exemple.pf/offres/feed/" }
```

- `secteur` : `pays`, `communes`, `etat` ou `prive`
- `jours` : durée de conservation après publication
- `employeur`, `contrat` (facultatifs) : valeur utilisée quand la source ne la donne pas
- `inclure`, `exclure` (facultatifs) : mots que le titre doit, ou ne doit pas, contenir
- `corps` (facultatif) : sélecteur CSS du texte, si ʻOhipa choisit le mauvais bloc de la page
- `complet` : `true` si la page montre toutes les offres en cours ; une offre disparue est alors marquée « Retirée du site »

Les autres sites sont lus par une fonction dédiée dans `extracteurs.mjs`. Si l'un d'eux change de présentation, il passera « En panne » dans le panneau Sources et sa fonction sera à adapter.

Tests : `node --test`
