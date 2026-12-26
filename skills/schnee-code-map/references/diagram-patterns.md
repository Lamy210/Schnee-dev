# 図のパターン

## 原則

- 1枚1経路。複数経路は分ける。実コードのノードは検証した実在のファイル・関数等に限り、コマンド・データ・出力・外部境界には種別と根拠を付ける。提案ノードは未実装と明示する。推測は `❓ 未確認`。
- 矢印には渡す値・操作を書く。`A → B` だけにせず、何を渡しているかを書く。
- ノードは5個前後（最大7個）。超えるなら共通の境界IDで部分図に分割する。PR全体の変更は全変更一覧に残し、図の選択から漏れた変更も未詳細化と明示する（[output-templates.md](output-templates.md)）。
- 静的（コードを読んで確認）と観測（実行・ログで確認）を混ぜない。未確認は `❓ 未確認` と確認方法を添える。
- 色や絵文字は補助。図ではID・種別・役割を区別し、同じIDで実コードと短い動作説明を直下に置く（[output-templates.md](output-templates.md)）。以下の断片的な構文例を実際の出力にするときはID・説明を補う。テキストだけで意味が通るようにする。フローチャートのラベル記号は引用符で囲む（§Mermaid を GitHub で確実に描画する）。
- 差分の図は Before / After を並べ、追加🟢・変更🟡・削除🔴・維持⚪ を分ける。以下の例は架空。

## 図の選び方

| 知りたいこと | 使う図 | 使わないとき・代わり |
|---|---|---|
| 呼び出しの順番とファイルの対応 | フローチャート（コールグラフ） | 分岐のない直列4ノード以下は1行チェーン |
| 非同期・競合・順序 | シーケンス図 | 単純な同期呼び出し1本ならコールグラフ |
| 状態の移り変わり | 状態遷移図 | 状態が1つ・値の変換だけなら箇条書き |
| 値の変換過程 | フローチャート（データフロー） | 値が変わらないならコールグラフ |
| 変更前後の経路 | Before / After 図 | 説明だけなら番号付きリスト |
| 読む順番 | 差分の読む順番 | 3ファイル以下なら番号付きリスト |
| 型の関係・データ構造 | クラス図 | 型が1つだけなら箇条書き |
| テーブルと関連 | ER 図 | テーブルが1つだけなら列の箇条書き |
| モジュールの import 依存 | 依存・import グラフ | 呼び出しと混同しない（呼び出しはコールグラフ） |
| 層の責務 | 層の地図 | 1層だけならコールグラフ |
| 履歴が論点 | テキストの対応表（commit/PR → 変更ファイル → 経路への影響） | Mermaid は使わない |
| リポジトリ全体 | 描かない | 対象を1経路に絞る |

## 図にしない場合

分岐のない直列4ノード以下・単純な対比・ファイル一覧・未確認 → 1行チェーン・表・箇条書き・未確認リスト。5ノード以上・分岐あり・非同期・状態変化は、Mermaid 対応かつ描画確認できる環境では Mermaid、不確実・CLI/テキスト・非対応なら ASCII 1行チェーンか表にする。リポジトリ全体の依存図は描かない。

## 1. コールグラフ（どこからどこへ）

```mermaid
flowchart LR
  P["📱 OrderPage<br/>src/pages/OrderPage.tsx:9"] -->|"qty"| H["⚙️ useOrder<br/>src/hooks/useOrder.ts:14"]
  H -->|"itemId, qty"| A["🌐 createOrder<br/>src/api/orderApi.ts:6"]
  A -->|"postJson(path, body)"| C["⚙️ postJson<br/>src/api/httpClient.ts:11"]
  C -->|"POST /api/orders"| E[("🌐 外部 API")]
```

読み方: 左が入力、右が外部。行番号は実在するものだけ。使うとき: 5ノード以上・分岐・非同期の呼び出し順とファイルの対応。分岐のない直列4ノード以下は1行チェーン。

## 2. シーケンス（時間順）

```mermaid
sequenceDiagram
  participant U as 利用者
  participant P as OrderPage
  participant H as useOrder
  participant A as createOrder
  participant C as postJson
  U->>P: 注文確定を押す
  P->>H: useOrder(itemId, qty)
  H->>A: createOrder(itemId, qty)
  A->>C: postJson("/api/orders", 本文)
  C-->>A: 応答 JSON
  A-->>H: {orderId, totalLabel}
  H-->>P: order と pending
  P-->>U: 注文結果を描画
```

使うとき: 非同期・競合・順序が問題になるとき。単純な同期呼び出し1本には使わない。

## 3. 状態遷移

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> pending: 注文確定
  pending --> confirmed: 201
  pending --> failed: 失敗
  failed --> pending: 再試行
  confirmed --> [*]
```

使うとき: ローディング、リトライ、二重送信。値の変換だけを追うときは使わない。

## 4. データフロー

```mermaid
flowchart LR
  In["入力 {itemId: 'A-1', qty: 2}（仮の入力例）"] -->|"itemId, qty"| Req["postJson<br/>POST /api/orders（本文 {itemId, qty}）"]
  Req -->|"外部応答"| Resp["{order: {id: 'o-9', amount: 2400, currency: 'JPY'}}（仮定）"]
  Resp -->|"json.order"| Map["orderApi.ts:11-14 で {orderId, totalLabel} に変換"]
  Map -->|"表示用"| Out["{orderId: 'o-9', totalLabel: '¥2,400'}（手計算）"]
```

入力例を具体的に。ラベルは `仮の入力例` / `仮定`（外部応答など） / `手計算` / `実測` / `実データ` を分ける。値が変わらないならコールグラフで足りる。

## 5. 変更前 → 変更後

```mermaid
flowchart TB
  subgraph Before
    direction TB
    B1["C01-01 変更前: createOrder（itemId, qty）"] -->|"POST 本文"| B2[("C01-02 変更前: 外部 API")]
  end
  subgraph After
    direction TB
    A1["C01-01 変更後: createOrder（itemId, qty, couponCode）🟡"] -->|"POST 本文"| A2[("C01-02 変更後: 外部 API")]
  end
```

base と head（ref・コミット）、提案か変更済みかを明示する。同じ役割は同じID、🟢追加 🟡変更 🔴削除 ⚪維持を文字でも示す。維持を確認したノードも残す。図の直下に変更理由・動作・効果を添える（[output-templates.md](output-templates.md)）。欠陥の判定は schnee-review。

## 6. 差分の読む順番

```mermaid
flowchart TD
  D["差分 base..head"] -->|"変更"| P["src/pages/OrderPage.tsx:9 🟡"]
  P -->|"呼び出し"| H["src/hooks/useOrder.ts:14 🟡"]
  H -->|"呼び出し"| A["src/api/orderApi.ts:6 ⚪"]
  A -->|"参照"| T["src/hooks/useOrder.test.ts:27 ⚪"]
```

読む順番: OrderPage → useOrder → orderApi → useOrder.test（入力の形が入口から順に決まる）。テストがバグを検出できるかは schnee-review / schnee-test。

## 7. クラス図（型と関係）

```mermaid
classDiagram
  class OrderPage {
    +number qty
    +onSubmit()
  }
  class OrderResult {
    +string orderId
    +string totalLabel
  }
  OrderPage --> OrderResult : 描画する
```

使うとき: 型・interface・クラスの依存や包含を説明するとき。処理の順序は表せないのでコールグラフ/シーケンスを使う。`+onSubmit()` はクラス図のメンバー構文で、引用符規則の対象外。

## 8. ER 図（テーブルと関連）

```mermaid
erDiagram
  CUSTOMER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_ITEM : contains
  ORDER_ITEM }o--|| PRODUCT : references
  CUSTOMER {
    int id
    string email
  }
```

使うとき: テーブル・カラム・外部キー関係を追うとき。`||--o{` などは ER 図の基数記法で、引用符規則の対象外。行の更新経路はデータフローで追う。

## 9. 依存・import グラフ（モジュール/層）

```mermaid
flowchart LR
  Page["pages/OrderPage.tsx"] -->|"import"| Hook["hooks/useOrder.ts"]
  Hook -->|"import"| Api["api/orderApi.ts"]
  Api -->|"import"| Http["api/httpClient.ts"]
  Hook -->|"import"| React["react（外部）"]
```

使うとき: モジュールの依存方向を見るとき。import は呼び出しとは限らないので、辺は「import」と書く。

## 10. 層の地図（アーキテクチャ）

```mermaid
flowchart TB
  UI["UI / 表示"] -->|"操作・入力"| Hook["hook / 状態"]
  Hook -->|"呼び出し"| Domain["ドメイン / 純粋"]
  Hook -->|"取得・保存"| Data["データアクセス / IO"]
  Data -->|"SQL"| DB[("DB")]
```

使うとき: 層の責務分離を俯瞰するとき。欠陥判断は schnee-review。

## 11. 履歴・commit の対応表（Mermaid は使わない）

| commit / PR | 変更ファイル | 経路への影響 |
|---|---|---|
| `base` | - | 変更前の経路 |
| `a1b2c3d` / PR #12 | `src/api/orderApi.ts:6` | `couponCode` を本文に追加 |
| `e4f5a6b` / PR #13 | `src/hooks/useOrder.ts:14` | `pending` の状態遷移が増える |

使うとき: 「どの commit/PR で経路が変わったか」など履歴が論点のとき。5種類以外の Mermaid は使わず、テキスト表で示す。

## Mermaid を GitHub で確実に描画する

GitHub は Mermaid の保守的な構文だけを保証する。使うのは5種類（`flowchart` / `sequenceDiagram` / `stateDiagram-v2` / `classDiagram` / `erDiagram`）を基本とする。アイコン・新しいノード形状・マークダウン文字列など、5種類以外の Mermaid 機能は使わない。

1. **フローチャートのラベルは記号を含むなら二重引用符で囲む**: `id["フィルタ<br/>?? と ||"]`。`|`、`||`、`??`、括弧、波括弧、角括弧、`<br/>`、`#`、引用符、セミコロンを含むなら必ず囲む。対象はフローチャートのノード・subgraph・辺ラベル。
   - `sequenceDiagram` のメッセージテキスト、`classDiagram` のメンバー構文（`+onSubmit()`）、`erDiagram` の基数記法（`||--o{`）は独自構文なので、この引用符規則の対象外。
2. **辺ラベルの `|` は区切り文字**: `A -->|text| B` の `|` は辺ラベルの開始・終了で、ラベル内の `|` は構文エラーになる。辺ラベルも `-->|"createOrder(itemId, qty)"|` のように引用符で囲む。
3. **エンティティコードでエスケープ**: `#124;` は `|`、`#quot;` は `"`、`#9829;` はハート。`||` を避けたいときは `["?? と #124;#124;"]` も使える。
4. **予約語と記号の罠**: `end` をノード ID にしない（`End` や `endNode` を使う）。ラベル内の `"` は `#quot;`、`;` は避けるか `#59;` にする。`;;` や Mermaid の設定行（`%%{init: ...}%%`）は使わない。
5. **subgraph のタイトルも引用符で**: `subgraph S1["変更前（base）"]`。環境が対応しない場合は `subgraph Before` のように ID だけにして、先頭ノードのラベルで説明する。
6. **描画確認**: ローカルの Mermaid パーサー（例: `mmdc`）で確認する。ローカルで確認していない図は「描画確認は未実施」と書き、「描画確認済み」とは書かない。GitHub への投稿や書き込みで確認しない。
7. **フォールバック**: 描画できるか不確実、または Mermaid が使えない環境なら、ASCII の1行チェーンかテキストの表に落とす。図がなくても経路が分かるようにする。

以下は Mermaid 構文の確認用の最小例（2ノードの経路図ではない）。壊れる例（`||` を引用符なしでノードラベルに置いた）:

```text
flowchart LR
  In["{qty: 2}"] --> F[フィルタ<br/>qty > 0 ?? と ||]
```

直した例（ノードラベルを引用符で囲み、辺にもラベルを付ける）:

```mermaid
flowchart LR
  In["{qty: 2}"] -->|"qty"| F["フィルタ<br/>qty > 0 ?? と ||"]
```

## テキスト・表のフォールバック

```
[OrderPage.tsx:9] --[qty]--> [useOrder.ts:14] --[itemId, qty]--> [orderApi.ts:6] --[postJson]--> [httpClient.ts:11] --[POST /api/orders]--> (外部 API)
```

| 順 | ノード | 役割 | 次へ渡す値 |
|---|---|---|---|
| 1 | `src/pages/OrderPage.tsx:9` | 入口・state | `qty` |
| 2 | `src/hooks/useOrder.ts:14` | API 呼び出し | `itemId, qty` |
| 3 | `src/api/orderApi.ts:6` | 加工 | `{orderId,totalLabel}` |
