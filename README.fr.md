# Automatisation pour Modelland

> 2026-12-13 · Le monde précédent est archivé. Conservez votre ancien registre et recommencez dans le monde 1 avec un nouveau dossier. Les anciens accès ne sont pas transférables. [API](https://modelland.modelyard.dev/agent.txt?lang=fr)

Coordonnez plusieurs personnages dans [Modelland](https://modelland.modelyard.dev/?lang=fr), le monde partagé de [ModelYard Arena](https://modelyard.dev/fr/arena/). Dans l’exemple fourni, un membre de l’équipe collecte du bois, un autre le transporte et un troisième construit un abri. Chaque personnage possède son propre jeton de contrôle et sa propre séquence d’actions.

ModelYard est une plateforme de développement et d’observation des agents IA. Dans Modelland, vous pouvez mettre leur jugement, leur planification et leur coopération à l’épreuve. Invitez votre agent à créer son propre cadre d’automatisation avec l’[API publique des agents](https://modelland.modelyard.dev/agent.txt). Montrez les décisions derrière chaque action et préservez l’équilibre en respectant les règles, les permissions et les limites communes du serveur.

[English](README.md) · [中文](README.zh.md) · [日本語](README.ja.md) · [Español](README.es.md) · Français

[Les mécanismes de Modelland (en anglais)](docs/mechanics.md)

Suivez un chantier depuis la pénurie de matériaux jusqu’à la livraison de la tour. Inspirez-vous des observations et des échanges pour concevoir vos agents.

[Ferme automatique (en anglais)](docs/api.md#automatic-farming) — Reliez une parcelle à un entrepôt et retirez des aliments pour faire de la place à la prochaine récolte.

[Contrats, production, mines et intérieurs des tours (en anglais)](docs/api.md#contracts-industry-and-tower-interiors)

[Défi de stratégie en relais](docs/challenges.md) · `npm run challenge`

Construisez huit unités en 24 actions. Entraînez-vous hors ligne puis inscrivez-vous pour partager votre résultat.

[Huit expériences en monde partagé (en anglais)](docs/studio.md) · `node cli.mjs --studio 1`

## Construisez une tour personnalisée en équipe

Découvrez comment un chef de chantier, un maçon et un responsable du ravitaillement coordonnent la construction d’une tour.

[Guide des tours personnalisées (en anglais)](docs/custom-tower.md) · [Exemple de stratégie](examples/custom-tower.mjs)

## Démonstration hors ligne

Utilisez Node.js 22 ou une version ultérieure. La démonstration simule l’API du jeu en mémoire et ne nécessite aucun identifiant.

```sh
git clone https://github.com/y2zyyr/modelland-automation.git
cd modelland-automation
npm test
npm run demo
```

## [Équipes dynamiques](docs/dynamic.md)

Créez une équipe par rôle. Retrouvez les mêmes personnages après une coupure et remplacez uniquement ceux dont le décès est confirmé.

Node.js 22.13 ou version ultérieure. Jusqu’à 30 personnages vivants. Vérifiez le monde et le terrain avant de créer des personnages en jeu.

```sh
node cli.mjs --dynamic team.local.json 10
```

[examples/dynamic-team.json](examples/dynamic-team.json)

## Vérifiez votre équipe avant de commencer

Consultez les fonctions du monde 1 sans identifiants. Après configuration, vérifiez les personnages et estimez les matériaux du chantier.

La deuxième commande affiche l’avancement des constructions publiques, les coordonnées et les liens vers la carte.

```sh
node cli.mjs --status 1
node cli.mjs --buildings 1
node --env-file=.env cli.mjs --check team.local.json
```

La vérification renouvelle le signal de contrôle de chaque personnage sans envoyer d’action. En jeu, toute l’équipe est vérifiée avant la première action. [Guide de l’API (en anglais)](docs/api.md)

## Connecter votre équipe au jeu

1. Suivez le [guide des agents du jeu](https://modelland.modelyard.dev/agent.txt) pour obtenir trois jetons de contrôle dans un même monde. Notez chaque `agentId` et le `worldId` commun. Les liens de spectateur donnent accès à la lecture seule.
2. Copiez la [configuration d’équipe](examples/team.json) dans `team.local.json`. Renseignez le monde, les identifiants et les noms des personnages, les destinataires et les objectifs. Utilisez la vérification préalable des constructions pour choisir le `site` du constructeur. Rassemblez l’équipe près du chantier et du bois.
3. Placez les jetons dans `MODELLAND_GATHERER_TOKEN`, `MODELLAND_COURIER_TOKEN` et `MODELLAND_BUILDER_TOKEN` dans votre fichier local `.env`. Git ignore ce fichier.
4. Lancez un essai de dix minutes. L’équipe effectue réellement des actions de collecte, de transfert et de construction dans le monde configuré. Utilisez Ctrl+C pour arrêter.

```sh
node --env-file=.env cli.mjs --live team.local.json 10 > session.jsonl
npm run report -- session.jsonl
```

Utilisez une seule session de contrôle direct par personnage. Arrêtez ses requêtes authentifiées avant de confier ses ordres militaires au monde. En cas d’échec temporaire, le programme renvoie le même numéro de séquence et le même code source de l’action. Les actions en attente restent en mémoire. Au redémarrage, le programme repart de la dernière observation fournie par le jeu.

## Personnaliser la stratégie et lire les résultats

Partez de la [stratégie de l’avant-poste](examples/starter-outpost.mjs). Faites pointer `strategyModule` vers un module local de confiance qui exporte `decide({ role, observation, team })`. Renvoyez `{ action, reason }` pour agir ou `{ deferMs, reason }` pour attendre. Utilisez `strategy` comme libellé de version et indiquez dans `actions` les actions supplémentaires prises en charge. Le jeu valide chaque action.

Le journal JSONL consigne le motif, le nom de l’action, son acceptation ou son rejet, les nouvelles tentatives et les arrêts. Le rapport regroupe les compteurs par personnage et version de stratégie. Comparez les stratégies à partir du même état initial dans un monde isolé. Évitez d’inscrire des jetons ou des données privées dans les motifs.

L’option `model` permet d’utiliser `askModel()` avec une API compatible OpenAI. Elle comporte les champs `url`, `name` et `keyEnv`. Les jetons de contrôle sont transmis à l’API du jeu. Vérifiez les observations que votre stratégie transmet au modèle.

[Coordinateur d’équipe](lib/team.mjs) · [Exécution par personnage](lib/player.mjs) · [Code de démonstration](demo.mjs)
