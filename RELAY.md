# SODA SPLASH! の対戦中継

ゲームは[GitHub Pages](https://oisiigit.github.io/ink-rush-arena/?v=cloud1)から配信します。試合、ボイスチャット、PCからiPadへの操作はCloudflare Workersの専用WebSocketで中継します。プレイヤー同士の直接接続や、障害時に別のサーバーへ自動でつなぐ処理はありません。

## 無料版での運用

- [Workers Free](https://developers.cloudflare.com/workers/platform/limits/) は通常リクエストが1日10万件です。[Durable Objects Free](https://developers.cloudflare.com/durable-objects/platform/pricing/) は1日10万リクエスト相当、実行時間は1日13,000 GB秒までです。どちらもアカウント内で共有し、日本時間の午前9時に更新されます。日ごとの手動更新は要りません。
- 接続開始は1件、Durable Objectsが受け取るWebSocketメッセージは20件で1リクエスト相当です。中継内の保護機能はこれらを換算して1日9万件相当までに制限します。試合の進行と音声のデータはまとめて送信します。
- 複数の待合室が枠を超えて使わないよう、共通カウンターから1回につき60件相当を先に確保します。再起動で未使用分が失効することがあります。カウンター呼び出し、その他のHTTP通信、実行時間、他サービスの使用量はこの見積もりに含まれません。事業者側の制限が先にかかる場合もあります。
- 上限に達した場合、対戦中でも接続が終了することがあります。中継から上限の通知を受け取った場合はリセット時刻を表示します。Cloudflare側で接続を遮断された場合は接続エラーを表示します。どちらの場合も「ボット戦で遊ぶ」を選べます。勝敗が確定していない試合は記録しません。
- 無料枠で止める前提は、アカウントがWorkers Freeであることです。ゲームは料金プランを変更しません。有料プランへ移行すると、このカウンターだけでは費用を制限できません。GitHub Pagesの配信には[別の利用上限](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits)があります。

## 通信と保存

- [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages)は接続元IPアドレスを記録します。オンライン機能の利用時には[Cloudflare](https://www.cloudflare.com/privacypolicy/)も接続元を把握できます。中継プログラムはIPアドレス、HTTPヘッダーや通信経路の候補を参加者に送りません。
- `GET /health` はサービス名と通信バージョンだけを返します。対戦には `/soda/v1` を使います。ブラウザーからの接続は発信元とプロトコルを照合します。送信元の席はサーバーが割り当て、種類・回数・宛先・試合IDを検査します。発信元の照合だけで本人確認はできません。
- 招待コードや操作用コードは本文で扱い、接続URLには載せません。接続時に伝えるのは待合室を振り分ける区分です。ブラウザー側の招待リンクは `#` 以降にコードを含むため、むやみに共有しないでください。
- `SodaLobby` はランダム戦の共通待ち列、指定モードの待ち列、友だち用の部屋、操作用の接続を分けて受け持ちます。参加者と試合はメモリー上だけで管理します。再デプロイ時にはプレイ中の接続が切れることがあります。
- `SodaMeter` はSQLiteに日付と確保した量の合計を記録します。ユーザーごとの履歴、録音、マイクデータ、住所録は保存しません。アプリケーションのリクエストログとトレースは無効です。
- 音声は初期オフです。参加時に使い捨ての鍵を作り、相手ごとに暗号化して中継します。本人確認や鍵の読み合わせはありません。操作データは9個の数値に制限します。試合の時間、命中、塗り、勝敗はホストが計算します。ホストの改造を完全には防げません。

## メンテナンス

1. このプロジェクトはNode.js 24とWrangler 4.177.0で検証しています。`npm ci --ignore-scripts` と `npm test` を実行します。手元で対戦する場合は `npm start` を実行して、同じPCの別々のブラウザーで開きます。LAN版のURLにはPCのLANアドレスが含まれる場合があります。
2. Cloudflare側を検証するときはプロジェクトのルートから次のコマンドを使います。検証用のポートはPC内だけに公開します。

```sh
npx wrangler@4.177.0 deploy --dry-run
npx wrangler@4.177.0 dev --local --ip 127.0.0.1 --port 49631
```

3. 別のターミナルで環境変数 `SODA_TEST_WORKER_PORT` を `49631` に設定し、`node --test tests/relay.test.mjs` を実行すると接続試験がローカルのWorkerを通ります。試験後は環境変数を外します。ランダム戦の自動試験は公開サーバーには向けません。
4. 公開時には `npx wrangler@4.177.0 whoami` で自分のCloudflareアカウントであることを確認し、ダッシュボードでWorkers Freeを確認します。管理するWorkerが `soda-splash-relay` であることと、設定に差分がないことを確認して `npx wrangler@4.177.0 deploy --keep-vars` を実行します。認証情報をソース、チャットやGitへ貼り付けないでください。
5. 所有を確認した実際のURLを使い `node tools/relay-address.mjs --check https://soda-splash-relay.<サブドメイン>.workers.dev` で応答と2接続の専用ルームを確認します。中継先を変更する場合だけ `--check` を `--set` に変えます。この操作はブラウザーの接続許可、モジュールのバージョンとハッシュも更新します。招待リンクや第三者から送られたホスト名を登録しないでください。
6. 配信前に `npm test` を実行し、対象ファイルをGitのステージに登録します。`node tools/check-release.mjs` で公開ファイルを検査したうえで、ソースはmain、publicの中身はgh-pagesに反映します。
7. 廃止する前に `node tools/relay-address.mjs --disable` を実行し、両方のブランチへ反映してください。古いタブやキャッシュが失効するまでホスト名を第三者に渡さないでください。
