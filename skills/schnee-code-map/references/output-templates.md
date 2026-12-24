# 出力テンプレートと例

`schnee-code-map` の補助資料。Level 別の出力、差分、読む順番、架空の注文フローによる記入例。

## 1. 通常出力（Level 1 + Level 2）

短く15〜30行。見出しの順は固定。境界値1つと未確認/エラーリスクは Level 2 に含める。

```markdown
## 経路: [操作・処理名]
（1枚の図。矢印に渡す値を書く）
読む順番: [入口] → [呼び出し先] → [出口]（[1行の理由]）
データフロー: `具体入力`（仮の入力例）→ 処理 → `具体出力`（手計算）
境界/リスク: [境界値1つの挙動] / [未確認・エラーリスク（確認方法）]
根拠: `パス:行` / `パス:行`
未確認: [未確認と確認方法]
```

- 図にないノードを本文で増やさない。推測は `❓ 未確認` と書き、確認方法を1つ添える。
- 外部応答などリポジトリ外の値は `仮定`、計算で導ける値は `手計算`、実行結果は `実測` と書く。

## 2. 詳細出力（Level 3）

指定部分だけを足す。全部盛りにしない。

| 足すもの | 条件 |
|---|---|
| コード抜粋（該当行と最小限の前後） | 指定部分のみ。行番号を添える |
| 全分岐・エラー経路の列挙 | 通常は Level 2 で境界とリスクを1行ずつ。求められたら全分岐を1経路ずつ描く |
| 状態遷移 | ローディング・リトライ・二重送信が関わるとき |
| Before / After | base / head の ref かコミットを明示 |
| 外部依存 | リポジトリ外は「未確認（リポジトリ外）」と確認方法 |
| 実行確認 | 実施したか、していないなら「未実施」 |

## 3. 差分・読む順番だけの出力

差分: base → head を明示し、変更前 → 変更後の図（🟢追加 🟡変更 🔴削除 ⚪維持）と影響範囲を書く。欠陥の判定やマージ判断は書かない（schnee-review）。

読む順番だけ: 番号付きリストで `パス:行` と1行の理由を添える。図は省略してよい。

```text
1. src/pages/OrderPage.tsx:9 — 入口。qty の state を定義
2. src/hooks/useOrder.ts:14 — qty を受けて注文 API を呼ぶ
3. src/api/orderApi.ts:6 — 応答を {orderId,totalLabel} に加工
```

## 4. 記入例（架空の注文フロー）

入力: 「注文ボタンを押したらどこまで処理される？」（Level 1 + Level 2、通常出力）

```mermaid
flowchart LR
  P["📱 OrderPage<br/>src/pages/OrderPage.tsx:9"] -->|"qty"| H["⚙️ useOrder<br/>src/hooks/useOrder.ts:14"]
  H -->|"itemId, qty"| A["🌐 createOrder<br/>src/api/orderApi.ts:6"]
  A -->|"postJson(path, body)"| C["⚙️ postJson<br/>src/api/httpClient.ts:11"]
  C -->|"POST /api/orders"| E[("🌐 外部 API")]
```

Level 2:
- `src/pages/OrderPage.tsx:9-12` — `OrderPage`。`qty` の state（10行目）と `useOrder(itemId, qty)`（11行目）、結果描画（12行目）。
- `src/hooks/useOrder.ts:14-26` — `useOrder`。`useEffect`（18行目）で `itemId` / `qty` を監視。数量0以下は 19 行目で早期 return（表示は未確認）。20行目 `setPending(true)`、21行目 `createOrder(itemId, qty)`、22行目 `setOrder`、23行目 `setPending(false)`。`.catch` なし。
- `src/api/orderApi.ts:6-15` — `createOrder`。8行目 `postJson("/api/orders", ...)`、11-14行目 `json.order` を `{orderId,totalLabel}` に加工。📦 加工の中心は 11-14 行目。
- `src/api/httpClient.ts:11-16` — `postJson`。12行目 `fetch`、13行目 `!res.ok` で throw、外部は `POST /api/orders`（未確認）。

読む順番: `OrderPage.tsx:9` → `useOrder.ts:14` → `orderApi.ts:6` → `httpClient.ts:11`（入力の形が決まる順）。

データフロー: `{itemId:"A-1", qty:2}`（仮の入力例）→ `POST /api/orders` 本文 `{itemId:"A-1", qty:2}` → 応答 `{order:{id:"o-9", amount:2400, currency:"JPY"}}`（仮定）→ `{orderId:"o-9", totalLabel:"¥2,400"}`（手計算）→ 📱 注文結果。

境界: 数量0は `useOrder.ts:19` で早期 return。表示仕様は `❓ 未確認`（確認方法: 数量0で画面を確認する）。

エラー経路: `httpClient.ts:13` の throw に対し、`useOrder.ts:21-23` は `.then` / `.finally` のみで `.catch` がない → コード上は未捕捉（静的。実行確認は未実施）。

未確認: 外部 API `POST /api/orders` の仕様（確認方法: API 仕様書を確認する）、数量0の表示（確認方法: 数量0で画面を確認する）。
