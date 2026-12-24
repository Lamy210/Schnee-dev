# 出力テンプレートと例

`schnee-code-map` の補助資料。Level 別の出力、差分、読む順番、fixture の完全例。例はすべて架空。

## 1. 通常出力（Level 1 + Level 2）

短く15〜30行。見出しの順は固定。

```markdown
## 経路: [操作・処理名]
（1枚の図。矢印に渡す値を書く）
読む順番: [入口] → [呼び出し先] → [出口]
データフロー: `具体入力`（仮の入力例）→ 処理 → `具体出力`（手計算）
根拠: `パス:行` / `パス:行`
未確認: [未確認と確認方法]
```

- 図にないノードを本文で増やさない。推測は「推測」と書き、確認方法を1つ添える。

## 2. 詳細出力（Level 3）

指定部分だけを足す。全部盛りにしない。

| 足すもの | 条件 |
|---|---|
| コード抜粋（該当行と最小限の前後） | 行番号を添える |
| 分岐・エラー経路 | 通常経路と別に1経路として描く |
| 状態遷移 | ローディング・リトライ・二重送信が関わるとき |
| Before / After | base / head の ref かコミットを明示 |
| 外部依存 | リポジトリ外は「未確認（リポジトリ外）」 |
| 実行確認 | 実施したか、していないなら「未実施」 |

## 3. 差分・読む順番だけの出力

差分: base → head を明示し、変更前 → 変更後の図（🟢追加 🟡変更 🔴削除 ⚪維持）と影響範囲を書く。欠陥の判定やマージ判断は書かない（schnee-review）。

読む順番だけ: 番号付きリストで `パス:行` と1行の理由を添える。図は省略してよい。

```text
1. src/pages/SearchPage.tsx:5 — 入口。keyword の state を定義
2. src/hooks/useSearch.ts:5 — keyword を受けて API を呼ぶ
3. src/api/searchApi.ts:4 — レスポンスを {id,label} に加工
```

## 4. 完全例（fixture: search-sample）

入力: 「検索ボタンを押したらどこまで処理される？」（Level 1 + Level 2）

```mermaid
flowchart LR
  UI["📱 SearchPage<br/>src/pages/SearchPage.tsx:5"] -->|"keyword"| Hook["⚙️ useSearch<br/>src/hooks/useSearch.ts:5"]
  Hook -->|"fetchSearch(keyword)"| API["🌐 fetchSearch<br/>src/api/searchApi.ts:4"]
  API -->|"GET /api/search?q=..."| Ext[("🗄 検索API（リポジトリ外）")]
```

Level 2:
- `src/pages/SearchPage.tsx:5-7` — `SearchPage`。`keyword` の state（6行目）と `useSearch(keyword)`（7行目）、結果描画（10-11行目）。
- `src/hooks/useSearch.ts:5-17` — `useSearch`。`useEffect`（9行目）で `keyword` を監視。空入力は 10 行目で return（仕様は未確認）。11行目 `setLoading(true)`、12行目 `fetchSearch(keyword)`、13行目 `setResults`、14行目 `setLoading(false)`。
- `src/api/searchApi.ts:4-11` — `fetchSearch`。5行目 `fetch`（`encodeURIComponent`）、6行目 `!res.ok` で throw、8-11行目 `json.items.map` で `{id,label}` に加工。📦 加工の中心は 8-11 行目。
- 🗄 外部: `GET /api/search?q=...`（リポジトリ外。仕様は未確認）。

読む順番: `SearchPage.tsx:5` → `useSearch.ts:5` → `searchApi.ts:4`。

データフロー: `{keyword:"りんご"}`（仮の入力例）→ `GET /api/search?q=%E3%82%8A%E3%82%93%E3%81%94` → 想定レスポンス `{items:[{id:1,name:"りんご"}]}`（手計算・実測ではない）→ `[{id:1,label:"りんご"}]` → 📱 結果一覧。

境界: 空文字 `""` は `useSearch.ts:10` で早期 return。その後の表示は未確認。

エラー経路: `searchApi.ts:6` の throw に対し、`useSearch.ts:12-14` は `.then` / `.finally` のみで `.catch` がない → コード上は未捕捉（静的。実行確認は未実施）。

未確認: バックエンドのフィルタ仕様、空入力時の表示、エラー時の実際の挙動。
