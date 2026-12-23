# 図のパターン

## 原則

- 1枚1経路。複数経路は分ける。
- ノードは実在するファイル・関数・テーブル・状態だけ。推測は `❓` を付ける。
- ラベルは省略しない。`A → B` だけにせず、何を渡しているかを書く。
- 色や絵文字は補助。テキストだけで意味が通るようにする。
- Mermaid が使えない環境向けに、同じ内容を1行の ASCII でも書けるようにする。
- 差分の図は Before / After を並べ、追加🟢・変更🟡・削除🔴・維持⚪ を分ける。

## 1. コールグラフ（どこからどこへ）

```mermaid
flowchart LR
  UI[SearchPage<br/>src/pages/SearchPage.tsx:42] --> Hook[useSearch<br/>src/hooks/useSearch.ts:18]
  Hook --> API[searchApi<br/>src/api/searchApi.ts:7]
  API --> DB[(検索API)]
```

読み方: 左が入力、右が外部。行番号は実在するものだけ。

## 2. シーケンス（時間順）

```mermaid
sequenceDiagram
  participant U as 利用者
  participant P as SearchPage
  participant H as useSearch
  participant A as searchApi
  U->>P: 検索語を入力
  P->>H: useSearch(keyword)
  H->>A: GET /api/search?q=...
  A-->>H: SearchResult[]
  H-->>P: {items, loading, error}
  P-->>U: 一覧を描画
```

使うとき: 非同期・競合・順序が問題になるとき。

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

使うとき: ローディング、リトライ、二重送信。

## 4. データフロー

```mermaid
flowchart LR
  In["{q: 'りんご'}"] --> F[フィルタ<br/>?? と ||]
  F --> Out[SearchResult[]]
```

入力例を具体的に。手計算と実測を分ける。

## 5. 変更前 → 変更後

```mermaid
flowchart TB
  subgraph Before
    B1[getOrder: id のみ] --> B2[(DB)]
  end
  subgraph After
    A1[getOrder: id + client_id] --> A2[(DB)]
  end
```

🟢追加 🟡変更 🔴削除。維持したノードも残す。

## 6. 差分の読み順

```mermaid
flowchart TD
  D[差分] --> R[routes.ts]
  R --> O[orders.ts]
  O --> T[orders.test.ts]
  T --> C{テストはバグを検出するか}
```

「どこから読むか」を答えるとき。

## 7. 層の地図

```mermaid
flowchart TB
  UI[UI / 表示] --> Hook[hook / 状態]
  Hook --> Domain[ドメイン / 純粋]
  Hook --> Data[データアクセス / IO]
  Data --> DB[(DB)]
```

責務分離のレビュー用。

## 出力の形

- 図1枚 + 1行の読み方 + 根拠（ファイル:行）。
- 詳細が必要なら Level 2 の表を続ける。
- 図にないノードを本文で急に増やさない。

## ASCII フォールバック

```
[SearchPage] → [useSearch] → [searchApi] → (検索API)
```
