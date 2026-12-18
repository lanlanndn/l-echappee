# 🧭 L'Échappée

Un jeu de plateau en ligne, de 2 à 4 joueurs, pour apprendre la liberté financière avec les règles de l'économie française. Une partie dure environ 45 minutes.

On joue entre amis dans le navigateur, sans compte et sans serveur. Le navigateur de la personne qui crée la salle héberge la partie, et les autres s'y connectent en pair-à-pair (WebRTC via PeerJS).

## Le jeu en bref

- **Le Manège** : chaque trimestre, vous touchez votre paie, puis vous lancez le dé. Les cases proposent des opportunités (immobilier, entreprises, bourse, SCPI), des marchés, des imprévus, des événements de vie, la banque, la formation, le chômage, les dons et les naissances.
- **Sortie du Manège** : vous sortez quand votre revenu passif net d'impôt couvre vos dépenses de vie. Vous partez alors sur **le Grand Large**.
- **Victoire** : acheter votre projet de vie, ou augmenter votre rente de 20 000 €/mois. À défaut, la partie s'arrête au temps limite et le meilleur ratio de liberté gagne.
- **Sprint final** : dès que le premier joueur sort du Manège, il reste 6 tours (réglable). Le jeu prévient 3 tours avant la fin, puis au dernier tour.
- **Grand Large** : OPA sur les entreprises des adversaires, dividendes de vos placements, et aléas (contrôle fiscal, procès, divorce) qui frappent tout le patrimoine liquide.
- **Holding et SCI** : sur le Grand Large, vos entreprises passent dans une holding et vos biens dans une SCI (onglet Holding, avec l'arbre des sociétés et les flux d'argent). Vous choisissez votre rémunération (salaire, dividendes, réserve), la holding achète et emprunte, les autres joueurs peuvent acheter des parts de votre SCI, et le prix de revente suit la conjoncture. Fiscalité volontairement légère.

### Les systèmes réalistes

- **Crédit immobilier** : 20 ans, au taux du moment. La banque refuse au-delà de 35 % d'endettement (règle du HCSF), avec 70 % des loyers comptés comme revenus. Frais de notaire de 7,5 %. Apport au choix.
- **Fiscalité** :
  - impôt sur le revenu par tranches, avec quotient familial ;
  - flat tax de 30 % ;
  - PEA ;
  - micro-foncier ;
  - LMNP ;
  - plus-values immobilières.
- **Conjoncture commune** : expansion, surchauffe, récession, reprise. Elle fait bouger les taux, la bourse, l'immobilier et le chômage, et des indicateurs avancés l'annoncent à l'avance.
- **Bourse vivante** : dix titres fictifs (ETF Monde, énergie, luxe, banque, biotech, crypto, SCPI, or, obligations d'État, et Novalis, une jeune pousse d'IA). Les cours bougent entre chaque joueur et suivent le marché, la conjoncture (avec sa rotation des secteurs, anticipée par la bourse) et des facteurs qui durent : taux et réunions de la BCE, prix de l'énergie, appétit pour le risque, consommation mondiale. L'or et les obligations servent de refuge. Volatilité qui monte après les krachs, nouvelles soudaines, bulles qui éclatent, cartes dont l'effet se prolonge et touche les titres liés. Un baromètre et un bilan « Pourquoi ça bouge » à chaque tour expliquent les mouvements. Novalis entre en bourse par une carte : une chance sur deux que les premiers mois soient une envolée ou une chute, puis le titre se stabilise.
- **Inflation annuelle** : les loyers sont indexés sur l'IRL et les salaires suivent partiellement.
- **Découvert renouvelable à 19 %** si un paiement n'est pas couvert, puis surendettement.
- **Autres systèmes** : chômage indemnisé (ARE), formation, livret A, prévoyance, garantie loyers impayés, DPE.
- **Travaux de rénovation** : depuis l'onglet de la carte, chaque logement peut être rénové une fois. Le devis se paie d'avance et le logement reste vide pendant le chantier. Le DPE gagne ensuite une à quatre classes au hasard, ce qui fait monter la valeur (+8 % par classe) et le loyer (+6 % par classe). Une fois sur trois, le devis dérape ; plus rarement, l'artisan fait faillite et ne rembourse que la moitié.
- **Start-up d'un ami** : si le pari réussit, la start-up grandit chaque année. Tant que vous la détenez, la petite affaire « Vente de la start-up » peut sortir : un groupe la rachète 5 fois sa valeur.
- **Casino d'Angers** : une petite affaire permet de prendre des parts du futur casino pour 10 000 € (un seul investisseur par partie). Dès qu'il a investi, l'onglet Casino s'ouvre pour tous : machine à sous, black jack et roulette européenne, avec les vraies probabilités (la maison gagne toujours sur la durée). On mise sa vraie trésorerie, de 10 € à 10 000 €, à tout moment  ; l'investisseur touche 7 % de chaque mise perdue.
- **Tout se passe à Angers** : appartements, immeubles, boulangerie, laverie, food-trucks… chaque bien a une adresse dans le centre-ville. Une maquette 3D, tirée des données de l'IGN, montre les bâtiments libres en blanc et les biens achetés à la couleur de leur propriétaire. Les réseaux et les affaires nationales n'ont pas d'adresse.
- **Entre joueurs** : enchères sous pli fermé sur les affaires refusées, cartes bourse réservées à celui qui les pioche, prêts entre joueurs, chat.
- **Pédagogie** : un bilan de fin de partie avec graphiques, et le simulateur « Ma vraie vie ».

## Jouer

1. Ouvrez le site, entrez un prénom, puis cliquez sur **Créer une salle**.
2. Envoyez le lien d'invitation (ou le code à 5 lettres) à vos amis.
3. Ajoutez des robots si vous êtes moins de 4, choisissez vos projets de vie, puis lancez la partie.

**L'écran de jeu** fonctionne sur ordinateur, tablette et smartphone :
- **Sur ordinateur**, le plateau est au centre et l'action du tour est posée juste dessous. À gauche, vous voyez les joueurs, le journal, le chat et la carte d'Angers. À droite, votre situation : la jauge de liberté, quatre chiffres clés et le résumé du mois. La fiche détaillée, la bourse, les joueurs, le journal et le chat s'ouvrent dans un panneau latéral, que vous fermez avec `Échap`.
- **Sur smartphone**, les onglets sont en bas de l'écran, et la vignette « Angers 3D », à côté des joueurs, ouvre la carte. L'action du tour s'affiche dans un tiroir : il s'ouvre quand c'est à vous de jouer et se réduit sinon. Depuis un autre onglet, un bouton « À vous de jouer » vous ramène au plateau.
- **Le menu ⋯** donne accès au lien d'invitation, au journal, aux règles, au simulateur « Ma vraie vie » et au bouton pour quitter.

**Conseils pour l'hôte :**
- Gardez l'onglet du jeu **ouvert et visible** pendant la partie. Un onglet en arrière-plan est ralenti par le navigateur.
- Si vous rechargez la page ou fermez l'onglet, cliquez sur « Reprendre la partie » : elle est sauvegardée dans votre navigateur.
- Les autres joueurs se reconnectent automatiquement.
- Pour arrêter avant la fin, ouvrez le menu ⋯ puis **Terminer la partie**. Le joueur le plus avancé gagne et chacun voit le tableau des scores. En cas d'égalité, le meilleur patrimoine net l'emporte.
- Un ami qui arrive après le lancement reprend la place d'un robot encore en course, avec sa fiche et ses biens. Gardez donc au moins un robot si vous attendez un retardataire. Sans robot libre, seuls les joueurs inscrits avant le lancement peuvent rejoindre.

**Relais de secours automatique.** Si la liaison directe n'aboutit pas en quelques secondes (box qui isole les appareils, 4G, serveur PeerJS injoignable depuis le téléphone…), l'invité bascule tout seul sur un relais : les messages passent par un serveur MQTT public (shiftr.io sur le port 443, qui passe même sur les réseaux filtrés comme Eduroam, puis EMQX et HiveMQ en secours), en WebSocket sécurisé. Il n'y a rien à régler.

- Les messages sont **chiffrés de bout en bout** (AES-GCM). La clé est dans le lien d'invitation, après le `#k=` : cette partie de l'adresse n'est jamais envoyée à un serveur. Un invité qui tape seulement le code de la salle utilise une clé tirée du code, donc partagez plutôt le lien.
- Le badge **🔁 Par le relais** indique qu'un invité passe par là ; l'hôte voit dans le menu ⋯ combien de joueurs l'utilisent.
- Ces serveurs publics sont gratuits et sans garantie de disponibilité : la liaison directe reste le premier choix.
- Pour tester, ajoutez `&forcer-relais` à l'adresse de l'invité : il passe directement par le relais.

**Toujours bloqué ?** Un relais TURN personnel reste possible :

1. Créez un compte gratuit sur [metered.ca](https://www.metered.ca/stun-turn), rubrique TURN Server.
2. Copiez le bloc d'identifiants (« ICE Servers Array »).
3. Chez l'hôte, sur l'écran d'accueil, ouvrez **Relais de connexion**, collez le bloc et enregistrez. Faites-le **avant** de créer la salle.
4. Le lien d'invitation contient alors le relais : les invités qui l'ouvrent n'ont rien à régler.

Les relais ne transportent que les messages du jeu, quelques kilo-octets par tour.

## Développement

```bash
npm install
```

```bash
npm run dev
```

```bash
npm test
```

```bash
npm run build
```

- Pour simuler plusieurs joueurs dans un même navigateur, ajoutez `?profil=nom` à l'adresse, avec un nom différent par onglet.
- Le moteur (`src/engine/`) est pur et déterministe : `applyAction(état, joueur, action)`. Les tests lancent 300 parties de robots pour vérifier l'équilibrage.

## Hébergement gratuit sur GitHub Pages

1. Créez un dépôt sur GitHub et poussez ce dossier sur la branche `main`.
2. Dans le dépôt, ouvrez **Settings → Pages → Source** et choisissez **GitHub Actions**.
3. À chaque push, le workflow `.github/workflows/deploy.yml` teste, construit et publie le site à l'adresse `https://<utilisateur>.github.io/<dépôt>/`.

Le service de mise en relation est le serveur public et gratuit de PeerJS. Aucune donnée de jeu n'y transite : seule la poignée de main WebRTC passe par lui. Le relais de secours utilise les brokers MQTT publics `broker.emqx.io` et `broker.hivemq.com`, sans compte ; les messages y passent chiffrés.
