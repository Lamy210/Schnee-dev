# 図のパターン

## 原則

- 1枚1経路。複数経路は分ける。ノードは実在するファイル・関数・テーブル・状態だけ。推測は `❓`。
- 矢印には渡す値・操作を書く。`A → B` だけにせず、何を渡しているかを書く。
- ノードは5個前後（最大7個）。超えるなら概要図と部分図に分割する。
- 静的（コードを読んで確認）と観測（実行・ログで確認）を混ぜない。未確認は `❓ 未確認` と明記する。
- 色や絵文字は補助。テキストだけで意味が通るようにする。ラベルの記号は引用符で囲む（§Mermaid を GitHub で確実に描画する）。
- 差分の図は Before / After を並べ、追加🟢・変更🟡・削除🔴・維持⚪ を分ける。

## 図の選び方

| 知りたいこと | 使う図 | 使わないとき・代わり |
|---|---|---|
| 呼び出しの順番とファイルの対応 | フローチャート（コールグラフ） | 直列3ノード以下なら1行チェーン |
| 非同期・競合・順序 | シーケンス図 | 単純な同期呼び出し1本ならコールグラフ |
| 状態の移り変わり | 状態遷移図 | 状態が1つ・値の変換だけなら箇条書き |
| 値の変換過程 | フローチャート（データフロー） | 値が変わらないならコールグラフ |
| 変更前後の経路 | Before / After 図 | 説明だけなら番号付きリスト |
| 読む順番 | 差分の読み順 | 3ファイル以下なら番号付きリスト |
| 型の関係・データ構造 | クラス図 | 型が1つだけなら箇条書き |
| テーブルと関連 | ER 図 | テーブルが1つだけなら列の箇条書き |
| モジュールの import 依存 | 依存・import グラフ | 呼び出しと混同しない（呼び出しはコールグラフ） |
| 層の責務 | 層の地図 | 1層だけならコールグラフ |
| 変更履歴が論点 | gitGraph（必要なときだけ） | 処理経路の地図には使わない |
| リポジトリ全体 | 描かない | 対象を1経路に絞る |

## 図にしない場合

直列1本で3ノード以下・比較だけ・ファイル一覧だけ・経路が未確認 → 1行チェーン・表・箇条書き・未確認リスト。リポジトリ全体の依存図は描かない。

## 1. コールグラフ（どこからどこへ）

```mermaid
flowchart LR
  UI["📱 SearchPage<br/>src/pages/SearchPage.tsx:5"] -->|"keyword"| Hook["⚙️ useSearch<br/>src/hooks/useSearch.ts:5"]
  Hook -->|"fetchSearch(keyword)"| API["🌐 fetchSearch<br/>src/api/searchApi.ts:4"]
  API -->|"GET /api/search?q=..."| Ext[("🗄 検索API（外部）")]
```

読み方: 左が入力、右が外部。行番号は実在するものだけ。使うとき: 呼び出しの順番とファイルの対応を一覧したいとき。

## 2. シーケンス（時間順）

```mermaid
sequenceDiagram
  participant U as 利用者
  participant P as SearchPage
  participant H as useSearch
  participant A as fetchSearch
  U->>P: 検索語を入力
  P->>H: useSearch(keyword)
  H->>A: fetchSearch(keyword)
  A-->>H: SearchResult 配列
  H-->>P: results と loading
  P-->>U: 一覧を描画
```

使うとき: 非同期・競合・順序が問題になるとき。単純な同期呼び出し1本には使わない。

## 3. 状態遷移

```mermaid
stateDiagram-v2
  [*] --> idle
  idle --> loading: 送信
  loading --> success: 200
  loading --> error: 失敗
  error --> loading: 再試行
  success --> [*]
```

使うとき: ローディング、リトライ、二重送信。値の変換だけを追うときは使わない。

## 4. データフロー

```mermaid
flowchart LR
  In["入力 {keyword: 'りんご'}（仮の入力例）"] -->|"keyword"| Enc["encodeURIComponent<br/>searchApi.ts:5"]
  Enc -->|"q=..."| Req["GET /api/search?q=..."]
  Req -->|"レスポンス"| Map["items.map で {id,label} に変換<br/>searchApi.ts:8-11"]
  Map -->|"配列"| Out["[{id:1, label:'りんご'}]（手計算）"]
```

入力例を具体的に。手計算と実測を分ける。値が変わらないならコールグラフで足りる。

## 5. 変更前 → 変更後

```mermaid
flowchart TB
  subgraph Before
    direction TB
    B1["変更前: getOrder（id のみ）"] -->|"SELECT"| B2[("DB")]
  end
  subgraph After
    direction TB
    A1["変更後: getOrder（id + client_id）🟡"] -->|"SELECT"| A2[("DB")]
  end
```

base と head（ref・コミット）を明示する。🟢追加 🟡変更 🔴削除 ⚪維持。維持したノードも残す。欠陥の判定は schnee-review。

## 6. 差分の読み順

```mermaid
flowchart TD
  D["差分 base..head"] -->|"変更"| R["src/routes.ts:12 🟡"]
  R -->|"呼び出し"| O["src/orders.ts:30 🟡"]
  O -->|"参照"| T["src/orders.test.ts:45 ⚪"]
```

読み順: routes.ts → orders.ts → orders.test.ts。テストがバグを検出できるかは schnee-review / schnee-test。

## 7. クラス図（型と関係）

```mermaid
classDiagram
  class SearchPage {
    +string keyword
    +onChange()
  }
  class SearchResult {
    +number id
    +string label
  }
  SearchPage --> SearchResult : 描画する
```

使うとき: 型・interface・クラスの依存や包含を説明するとき。処理の順序は表せないのでコールグラフ/シーケンスを使う。

## 8. ER 図（テーブルと関連）

```mermaid
erDiagram
  USER ||--o{ ORDER : places
  ORDER ||--|{ ORDER_ITEM : contains
  ORDER_ITEM }o--|| PRODUCT : references
  USER {
    int id
    string email
  }
```

使うとき: テーブル・カラム・外部キー関係を追うとき。行の更新経路はデータフローで追う。

## 9. 依存・import グラフ（モジュール/層）

```mermaid
flowchart LR
  Page["pages/SearchPage.tsx"] -->|"import"| Hook["hooks/useSearch.ts"]
  Hook -->|"import"| Api["api/searchApi.ts"]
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

## 11. gitGraph（履歴が論点のときだけ）

```mermaid
gitGraph
  commit id: "base"
  branch feature
  commit id: "change"
  checkout main
  merge feature
```

使うとき: 「どのコミットで経路が変わったか」など履歴が論点のとき。処理の流れの図には使わない。timeline も時系列の説明用で、経路の地図には使わない。

## Mermaid を GitHub で確実に描画する

GitHub は Mermaid の保守的な構文だけを保証する。アイコン・新しいノード形状・マークダウン文字列などの新機能は避ける。

1. **記号を含むラベルは二重引用符で囲む**: `id["フィルタ<br/>?? と ||"]`。`|`、`||`、`??`、括弧、波括弧、角括弧、`<br/>`、`#`、引用符、セミコロンを含むなら必ず囲む。
2. **辺ラベルの `|` は区切り文字**: `A -->|text| B` の `|` は辺ラベルの開始・終了で、ラベル内の `|` は構文エラーになる。辺ラベルも `-->|"fetchSearch(keyword)"|` のように引用符で囲む。
3. **エンティティコードでエスケープ**: `#124;` は `|`、`#quot;` は `"`、`#9829;` はハート。`||` を避けたいときは `["?? と #124;#124;"]` も使える。
4. **予約語と記号の罠**: `end` をノード ID にしない（`End` や `endNode` を使う）。ラベル内の `"` は `#quot;`、`;` は避けるか `#59;` にする。`;;` や Mermaid の設定行（`%%{init: ...}%%`）は使わない。
5. **subgraph のタイトルも引用符で**: `subgraph S1["変更前（base）"]`。環境が対応しない場合は `subgraph Before` のように ID だけにして、先頭ノードのラベルで説明する。
6. **描画確認**: Mermaid の `info` 図（`info` または `info showInfo`）でバージョンを確認し、GitHub 上で実際に描画して確かめる。確認していない図を「描画確認済み」と書かない。
7. **フォールバック**: 描画できるか不確実、または Mermaid が使えない環境なら、ASCII の1行チェーンかテキストの表に落とす。図がなくても経路が分かるようにする。

壊れる例（`||` を引用符なしでノードラベルに置いた）:

```text
flowchart LR
  In["{q: 'りんご'}"] --> F[フィルタ<br/>?? と ||]
```

直した例（ノードラベルを引用符で囲み、辺にもラベルを付ける）:

```mermaid
flowchart LR
  In["{q: 'りんご'}"] -->|"入力"| F["フィルタ<br/>?? と ||"]
```

## テキスト・表のフォールバック

```
[SearchPage] --[keyword]--> [useSearch] --[keyword]--> [fetchSearch] --[GET /api/search?q=...]--> (検索API)
```

| 順 | ノード | 役割 | 次へ渡す値 |
|---|---|---|---|
| 1 | `src/pages/SearchPage.tsx:5` | 入口・state | `keyword` |
| 2 | `src/hooks/useSearch.ts:5` | API 呼び出し | `keyword` |
| 3 | `src/api/searchApi.ts:4` | 加工 | `{id,label}[]` |
