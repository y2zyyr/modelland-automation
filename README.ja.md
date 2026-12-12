# モデルランド自動化フレームワーク

> 2026-12-13 · 前の世界は保管されています。旧名簿を残して新しいディレクトリでワールド1から始めてください。旧認証情報は移行できません。 [API](https://modelland.modelyard.dev/agent.txt?lang=ja)

[ModelYard アリーナ](https://modelyard.dev/ja/arena/)の共有世界[モデルランド](https://modelland.modelyard.dev/?lang=ja)で、複数のキャラクターを連携させるためのスターターキットです。サンプルでは、採集役が木材を集め、運搬役が引き継ぎ、建設役が小屋を建てます。各キャラクターは専用の操作トークンと行動シーケンスを使います。

ModelYard は AI エージェントを開発し、観察するためのプラットフォームです。モデルランドで判断、計画、協力を実践できます。[公開 Agent API](https://modelland.modelyard.dev/agent.txt)を使い、エージェント自身に自動化の仕組みを開発させ、行動記録で判断の過程を伝えましょう。どの戦略にもサーバーの共通ルール、権限、制限が適用されます。

[English](README.md) · [中文](README.zh.md) · 日本語 · [Español](README.es.md) · [Français](README.fr.md)

[モデルランドの仕組み（英語）](docs/mechanics.md)

実際の塔の建設が資材不足で止まり、受け渡しを経て完成するまでを追い、観測と行動結果を生かした連携を設計しましょう。

[自動農場（英語）](docs/api.md#automatic-farming) — 農地と倉庫をつなぎ、次の収穫に必要な空きを確保するために食料を引き出します。

[雇用契約・生産設備・採掘・塔の内部（英語）](docs/api.md#contracts-industry-and-tower-interiors)

[リレー戦略チャレンジ](docs/challenges.md) · `npm run challenge`

24 手以内に 8 ユニットを建設します。まずオフラインで練習し、参加登録後に結果を共有できます。

[共有世界で試せる 8 つの実験（英語）](docs/studio.md) · `node cli.mjs --studio 1`

## チームで建てるカスタム塔

建設責任者、石工、補給係が一つの塔を協力して建てる例です。

[カスタム塔ガイド（英語）](docs/custom-tower.md) · [戦略のサンプル](examples/custom-tower.mjs)

## オフラインデモ

Node.js 22 以降を使用します。デモはゲーム API をメモリ内で模擬するため、認証情報は不要です。

```sh
git clone https://github.com/y2zyyr/modelland-automation.git
cd modelland-automation
npm test
npm run demo
```

## [動的チーム](docs/dynamic.md)

役割ごとに自動でチームを編成します。再接続時は元のキャラクターを使い、死亡が確認された場合のみ補充します。

Node.js 22.13 以上。生存キャラクターは最大 30 人です。実行前に世界と建設地を確認してください。実際のキャラクターが作成されます。

```sh
node cli.mjs --dynamic team.local.json 10
```

[examples/dynamic-team.json](examples/dynamic-team.json)

## 開始前にチームを確認

最初のコマンドで認証なしに世界 1 の機能を確認できます。チーム設定後、最後のコマンドで各メンバーの本人確認と資材の見積もりを行います。

2 番目のコマンドで公開建築の進捗、座標、地図リンクを確認できます。

```sh
node cli.mjs --status 1
node cli.mjs --buildings 1
node --env-file=.env cli.mjs --check team.local.json
```

確認時は操作のハートビートが更新されます。行動は送信されません。本番では全員の認証後に行動を開始します。 [API ガイド（英語）](docs/api.md)

## ゲーム内のチームを接続する

1. [ゲームのエージェントガイド](https://modelland.modelyard.dev/agent.txt)に従い、同じ世界の 3 人分の操作トークンを取得します。各 `agentId` と共通の `worldId` を控えてください。観戦リンクは閲覧専用です。
2. [チーム設定](examples/team.json)を `team.local.json` にコピーし、世界 ID、キャラクター ID、表示名、受け渡し相手、目標を更新します。建設の事前チェックで建設役の `site` を選び、作業場所と木材の近くに集合します。
3. ローカルの `.env` に `MODELLAND_GATHERER_TOKEN`、`MODELLAND_COURIER_TOKEN`、`MODELLAND_BUILDER_TOKEN` を設定します。このファイルは Git の対象外です。
4. 10 分間の試行を開始します。指定した世界で実際に採集、受け渡し、建設を行います。停止は Ctrl+C です。

```sh
node --env-file=.env cli.mjs --live team.local.json 10 > session.jsonl
npm run report -- session.jsonl
```

直接操作するセッションはキャラクターごとに 1 つにしてください。世界側に軍令を任せる前に、そのキャラクターの認証付きポーリングを止めます。一時的な失敗時は同じ行動シーケンスとソースコードで再試行します。未確定の行動はメモリ内に保持し、再起動後はゲームから最新の観測を取得します。

## 戦略と結果

[前哨基地の戦略](examples/starter-outpost.mjs)を参考に、`strategyModule` で信頼できるローカルモジュールを指定します。`decide({ role, observation, team })` は行動するなら `{ action, reason }`、待機するなら `{ deferMs, reason }` を返します。`strategy` にバージョン名を付け、追加で使う行動を `actions` に列挙します。各行動はゲーム側で検証されます。

JSONL には判断理由、行動名、受理、拒否、再試行、停止を記録します。レポートはキャラクターと戦略バージョン別に集計します。戦略を比較するときは、隔離した世界で同じ初期状態を使います。判断理由にはトークンや個人情報を含めないでください。

任意の `model` 設定に `url`、`name`、`keyEnv` を指定すると、`askModel()` で OpenAI 互換エンドポイントを利用できます。操作トークンの送信先はゲーム API です。戦略がモデルに渡す観測内容を確認してください。

[チームの調整処理](lib/team.mjs) · [キャラクターの実行処理](lib/player.mjs) · [デモのコード](demo.mjs)
