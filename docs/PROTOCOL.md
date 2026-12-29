# 通信仕様 v1

## HTTP

POST /api/session: 同一Origin、JSON `{"adult":true}`。成功時、署名付き HttpOnly SameSite=Strict Cookie、30日有効（HTTPSはSecure）。アプリ内の匿名識別用。登録情報は取らない。

GET /api/ws: WebSocket Upgrade、同一Origin、署名Cookie必須。
管理API /api/admin/* は Authorization: Bearer ADMIN_TOKEN 必須。

- GET status: mode / waiting / rooms / connections
- POST mode: `{"mode":"open"}` / invite-only / closed
- GET reports: 直近50件の通報メタデータ
- GET report?id=...: 対象通報の詳細（証拠ストロークがあれば含む）
- DELETE report?id=...: 通報記録削除
- POST ban: `{"sid":"匿名識別子","hours":24}`。0で解除、最大720。

## WebSocket JSON

すべてのサーバーメッセージに serverNow（Unixミリ秒）がある。
ラウンド操作の roundId は必須。型や値が不正なら error を返す。

| client → server type | フィールド |
| --- | --- |
| ping | nonce (number) |
| create | なし |
| join | code (8文字) |
| queue | なし |
| leave | なし |
| submit | roundId, drawing |
| reaction | roundId, value (4種の定型文) |
| again | roundId |
| next | roundId |
| report | roundId, reason (inappropriate / personal_info / harassment / other) |

drawing は配列。例: `[{"t":"p","c":"#a93429","w":12,"p":[[0.1,0.4],[0.3,0.6]]}]`。t は p (pen) / e (eraser)、w は 5/12/25、p は0〜1に正規化された点の列。空の配列も描画なしとして許可。64KiB、240画、4000点。部屋作成・待機・ラウンドを同時に複数持てない。30メッセージ/10秒を超えると制限。

| server → client type | フィールド |
| --- | --- |
| hello | mode |
| pong | nonce |
| room | code, players |
| queue | waiting (現在待機中の人数、自分を含む) |
| round | roundId, role, spec (自分の担当/アンカーのみ), startAt, deadline, public |
| submitted | roundId |
| reveal | roundId, templateId, base, add (双方のストローク), public |
| reaction | roundId, value |
| again_wait / again_offer | roundId |
| ended | reason, public, keepResult |
| result_expired | roundId, reason (退出後の結果期限切れ) |
| reported / left | なし |
| error | code, message |

waiting → drawing → result → drawing（双方同意）または終了。publicのnextは待機列へ戻る。任意時点のleave、切断、失効は終了。サーバーが締切を決定し、クライアントは時差を推定。受信期限は deadline + 4000ms、両方届かなければ終了。ラウンド完了まで相手の筆跡や選択されたお題IDを送らない。静的に公表しているペア定義から相手担当を推測することは可能。

通常描画はDOストレージに個別キーで保存し、結果期限・再戦・通報・全停止で削除。合体後に片方が退出/次へ進んだ場合、残った人が保存・通報できるよう、元の結果期限まで一時保持（40件まで）。その間、残った人は旧roundIdのreportのみ送信できる。通報のみ、必要最小限の証拠保存。
