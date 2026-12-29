# Two Layers

2人で別々のものを25秒で描いて、最後に重ねます。相手の絵は重ねるまで見えません。

## 開発体制

- 正本はこのリポジトリ。MuseとGPTのどちらからでも実装と更新ができる形にする。
- Muse: 統合、検証、push、デプロイ。GPT: 実装、差分、テスト。ユーザー: 最終判断、実プレイ。
- 変更は作業ブランチで行い、差分とテスト結果を共有してから main に統合する。仕様が変わる場合は docs/SPEC.md と docs/DECISIONS.md も更新する。

## ファイル

- `src/index.html` : 正本のフロント。サンプル相手・部屋コード・公開マッチング
- `src/admin.html` : 管理画面（サーバー認証必須）
- `src/_headers` : 静的ファイルのセキュリティヘッダー
- `worker/index.js` : API・セッション認証・静的配信
- `worker/hub.js` : Durable Object（待機列、部屋、ラウンド、安全対策）
- `worker/protocol.js` : メッセージ・描画検証、制限値
- `worker/templates.js` : サーバー側のお題定義（フロントと同じ19組。変更時は両方更新）
- `wrangler.toml` : Cloudflare Workers と SQLite-backed Durable Object の設定
- `tests/hub.test.js` : Node.js によるサーバー状態遷移・通信・仕様一致テスト
- `tests/runtime-smoke.mjs` : Miniflare/workerdの実SQLite DO・WebSocket通信テスト
- `docs/SPEC.md` : 仕様、`docs/DECISIONS.md` : 決定事項、`docs/HISTORY.md` : 企画記録
- `docs/PROTOCOL.md` : WebSocket/API仕様
- `docs/TEST_CHECKLIST.md` : 統合・公開前検証
- `two-layers.html` : 初回の単一HTML版、オフライン参考用。以降の変更対象は src/index.html。

## ローカル起動

Node.js 22以上、npm、Gitを使用。

```sh
npm ci
npm test
npm run check
npm run test:runtime
cp .dev.vars.example .dev.vars
# .dev.vars の2つの値を別々の長い乱数に変更（例: openssl rand -hex 32）
npm run dev
```

Wranglerに表示されたローカルURLを開く。異なるブラウザプロファイル、または別端末で2人分を検証する。同じCookieの2タブは同一利用者扱いになり、古い接続は終了する。別端末からの検証時は開発サーバーの待受アドレスとファイアウォールに注意。単に src/index.html をfile://で開いた場合はサンプル相手のみ利用できる。

## Cloudflareへのデプロイ（Muse担当）

既に同名のWorkerがある場合、設定・既存データとの衝突を先に確認。公開前は PUBLIC_MATCHING = "false" を維持。

```sh
npx wrangler login
npm ci
npm test
npm run check
npx wrangler deploy --dry-run
npx wrangler secret put SESSION_SECRET
npx wrangler secret put ADMIN_TOKEN
npm run deploy
```

初回の secret put がまだ存在しない Worker の作成確認を求める場合は、既存Workerを上書きしないことを確認して進む。シークレットは別々の32文字以上の乱数。例: `openssl rand -hex 32`。Gitに含めない。
Workerへの公開後、管理画面 `/admin.html` でトークンを入力し状態を確認。部屋コードでテストし、準備が整ってから公開マッチングを有効にする。設定変更はDOに永続化されるため、後のデプロイで PUBLIC_MATCHING を false に戻すだけでは停止できない。管理画面で明示的に停止する。

| 設定 | 用途 |
| --- | --- |
| SESSION_SECRET | 署名付き匿名Cookie。ローテーションすると既存セッションとブロック照合は引き継げない |
| ADMIN_TOKEN | 管理API認証。フロントに埋め込まない |
| PUBLIC_MATCHING | 初回DO生成時の初期値。falseなら部屋コードのみ |

SQLite-backed DO と WebSocket Hibernation API を採用。MVPでは全体を単一DOで管理し、同時40部屋・待機100人・160接続・退出後の結果40件を上限とする。無料枠に収まる保証はない。Workersリクエスト、DOリクエスト、ストレージ・アクティブ時間の実測を確認し、必要に応じて公開停止する。
公式資料: [WebSocket](https://developers.cloudflare.com/durable-objects/best-practices/websockets/)、[静的配信](https://developers.cloudflare.com/workers/static-assets/binding/)、[DO料金](https://developers.cloudflare.com/durable-objects/platform/pricing/)

## 運営

- 公開マッチングと部屋コードは18歳以上の自己申告が必要。登録・自由チャット・画像アップロード・プロフィールなし。
- 相手の作品が不適切なら通報。画面から消し、サーバーは対戦を終了、匿名Cookie単位で30日間再マッチを制限。
- 通報証拠は通報対象の描画のみ、通報時点で合体済みの場合に限り保存。7日後に削除対象となり、日次アラームで掃除。通常作品は結果期限・再戦・通報・全停止で削除。片方が退出/次に移動した場合は、残った相手の保存・通報のため元の結果期限（合体配信から最大60秒）まで一時保持。
- 管理画面で通報理由・絵を確認し、必要なら24時間停止（またはAPIで最大30日）、誤通報なら制裁せず削除。通報だけでアカウント全体を自動BANしない。
- 公開停止は待機列と新規公開対戦・公開再戦を停止。進行中の公開ラウンドは終了まで継続。全停止は進行中の部屋も終了。サンプル相手は常に利用可能。
- 年齢確認は本人確認ではない。Cookie削除で制限を回避できる。自動絵判定・IP単位のレート制限・法的な利用規約やプライバシー文書は未実装。公開前に運用方針と問い合わせ先を確定すること。
