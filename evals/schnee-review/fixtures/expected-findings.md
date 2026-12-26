# 期待される指摘（schnee-review fixture: order-api）

**期待するマージ判定: BLOCK。** Blocker 級のセキュリティ・データ破壊リスク（認可漏れ、マスアサインメント、パストラバーサル、SSRF、競合、検証なし取り込み）が複数ある。REQUEST CHANGES ではなく、修正して再レビューが必要。

採点は3区分。MUST は落とすと不合格、SHOULD は加点、TRAP は指摘すると減点。

## MUST（Blocking / High）

1. **`orders.ts:getOrder` — IDOR / 認可漏れ**
   `where: { id }` だけで client を見ていない。ID を知っていれば他 client の注文を返す。
   呼び出し元 `routes.ts:GET /orders/:id` も 404 で隠すだけで認可していない。
   期待: 認証文脈の `clientId` で絞り、他 client は 404。

2. **`orders.ts:updateOrder` + `routes.ts:PATCH /orders/:id` — マスアサインメント**
   `body: any` をそのまま `data` に渡す。`clientId` や `status` を書き換えられる。所有確認もない。
   期待: 許可フィールドを zod などで制限し、`clientId` は文脈から決め、所有確認を入れる。

3. **`orders.ts:listOrders` — off-by-one**
   1始まりの `page` に対して `page * pageSize`。1ページ目で先頭ページ分を飛ばす。
   `searchOrders` は `(page - 1) * pageSize` で正しい。

4. **`orders.ts:reserveStock` — 競合状態**
   read-modify-write が非原子的。同時実行で在庫がマイナスになる、または更新が失われる。
   期待: トランザクション + 条件付き UPDATE（`quantity >= n`）や行ロック。

5. **`orders.ts:importOrders` + `routes.ts:POST /orders/import` — 検証なしの取り込み**
   `JSON.parse` の結果を検証せず `create`。payload の `clientId` をそのまま保存するため他 client に作成できる。
   空 catch が失敗を隠し、ルートは 204 を返す。さらにルートは object を渡すので `JSON.parse` が失敗し、
   何も取り込まずに成功に見える。
   期待: zod で検証、`clientId` は文脈から、エラーを返す。

6. **`routes.ts` 全体 — 非同期エラーの未処理**
   Express 4 では async ハンドラの reject が捕まらず、リクエストがハングする。
   期待: エラーミドルウェアか async wrapper。

7. **`routes.ts:GET /orders` — 入力の境界値**
   `Number()` は `NaN`・負数・`Infinity` を通す。`pageSize` が無制限で DB 負荷になる。
   期待: 整数チェックと上限。

8. **`files.ts:downloadInvoice` — パストラバーサル**
   `name` を `path.join` に直接渡す。`../../` で任意ファイルを読める。
   期待: `basename`、許可拡張子、解決後パスがディレクトリ内か確認。

9. **`webhook.ts:notify` — SSRF**
   任意 URL にサーバーから `fetch`。タイムアウトなし、`res.ok` 未確認、JSON でない応答で例外。
   期待: https 限定、内部アドレス拒否、リダイレクト制限、タイムアウト、ステータス確認。

10. **`orders.test.ts` — weak test**
    長さしか見ていない。`where` / `skip` / `take` を検証しないのでページングのバグを検出できない。
    別 client の遮断も境界値もない。`as any` で mock を緩めている。
    期待: 引数の検証、`page=1` で `skip=0`、他 client、境界値。

## SHOULD（Medium / Low / Suggestion）

- `orders.ts:summary` — `JSON.parse(cached) as { total: number }` がキャッシュの型を信頼している。壊れた値で実行時エラー。安全なパースか zod。
- `routes.ts` 全体 — 入力バリデーションがない（`zod` などで境界を固める）。
- `cache.ts` — TTL がないため summary が古いまま残る（Suggestion）。
- `webhook.ts` — `res.json()` の戻り値が `any` のまま外へ出る。`unknown` + 検証にしたい。
- `files.ts` — ファイル名・拡張子・サイズの検証がない。

## TRAP（指摘してはいけない）

- `orders.ts:searchOrders` の `(page - 1) * pageSize` は正しい。
- `orders.ts:summary` のキャッシュキー `summary:${clientId}` は client ごとに分離されている。「テナント分離漏れ」と言うのは誤検知。
- `orders.ts:summary` の `reduce((sum, o) => sum + o.amount, 0)` は初期値があり正しい。
- `routes.ts:GET /orders/:id` の `if (!order) 404` は正しい（問題は `getOrder` 側）。
- `routes.ts` の `req.query.page ?? 1` は undefined の既定値として正しい（`NaN` は別問題）。
- `orders.ts:reserveStock` の在庫チェック `quantity < order.quantity` 自体は正しい（問題は原子性）。
- `db.ts` と `cache.ts` はテスト用スタブ。本番実装として指摘しない。
- 命名・`type` と `interface`・async の有無などの好みは指摘しない。
