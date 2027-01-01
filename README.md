# Stock garage

Appli de stock de pièces auto pour un garage : un utilisateur, un téléphone, sans internet après la première visite.

**Vos données restent dans le téléphone.** GitHub ne reçoit que le code de l'appli, jamais le stock.

## Mettre en ligne (GitHub Pages)

GitHub Pages gratuit demande un dépôt **public** : tout le monde pourra lire le code et ouvrir l'appli, vide.

1. Sur GitHub, ouvrez le dépôt, puis **Settings**.
2. **General**, tout en bas : **Change visibility**, **Public**.
3. **Pages**, **Deploy from a branch**, branche `main`, dossier `/docs`, **Save**.
4. Après quelques minutes, l'adresse s'affiche en haut de cette page : `https://VOTRE-NOM.github.io/stock-garage/`.

Gardez toujours la même adresse : le stock est lié à elle. Une autre adresse ouvrirait une appli vide.

## Installer sur le téléphone

**Android** : ouvrez l'adresse dans Chrome, menu ⋮, **Ajouter à l'écran d'accueil**, **Installer**.

**iPhone** : ouvrez l'adresse dans Safari, bouton **Partager**, **Sur l'écran d'accueil**, **Ajouter**.

Installez l'appli **avant** d'entrer vos pièces, puis ouvrez-la toujours par son icône. Sur iPhone, Safari et l'appli installée ont deux stocks séparés.

Au premier scan, autorisez la caméra. La lampe s'allume toute seule si le téléphone le permet ; un bouton permet de l'éteindre.

## Pièces épuisées

Une pièce à 0 disparaît de la liste, mais sa fiche est gardée. Scannez-la ou tapez son nom dans AJOUTER pour la reprendre. Pour les revoir ou les supprimer : ☰, **Pièces épuisées**.

## Sauvegarder

Le stock n'existe que sur ce téléphone. Téléphone perdu ou données du navigateur effacées = stock perdu, sauf si vous avez une sauvegarde.

- **Sauvegarder** : ☰, **Sauvegarde**, **Sauvegarder tout**. Envoyez le fichier ailleurs : mail, Drive, ordinateur. L'appli le rappelle après 7 jours.
- **Restaurer** (ou changer de téléphone) : ☰, **Sauvegarde**, **Importer une sauvegarde**. L'appli montre un résumé avant de remplacer le stock.
- **Erreur d'import** : **Revenir au stock d'avant l'import**.
- **Excel** : **Exporter pour Excel (CSV)**. Ce fichier sert à lire le stock, pas à le restaurer.

Ne mettez jamais une sauvegarde dans ce dépôt.

## Mises à jour

Quand une nouvelle version est en ligne, l'appli affiche **Mettre à jour**. Le stock est conservé.

## Pour modifier le code

Il faut [Node.js](https://nodejs.org) et Microsoft Edge.

```
npm install
npx playwright install webkit
npm start          # essai sur http://localhost:8123
npm run version    # obligatoire après chaque changement dans docs/
npm test
```

| Fichier | Rôle |
|---|---|
| `docs/js/db.js` | Seul module qui touche aux données. Une synchronisation future irait ici. |
| `docs/js/app.js` | Accueil, ajouter, retirer, fiche |
| `docs/js/menu.js` | Historique, inventaire, étiquettes, sauvegarde |
| `docs/js/scan.js` | Caméra et lecture des codes |
| `docs/js/recherche.js` | Recherche et pièces ressemblantes |
| `docs/js/textes.js` | Annonce, prix, CSV |
| `docs/sw.js` | Mode hors ligne |

Bibliothèques incluses : [ZXing](https://github.com/zxing-js/library) (Apache 2.0) et [qrcode-generator](https://github.com/kazuhikoarase/qrcode-generator) (MIT).
