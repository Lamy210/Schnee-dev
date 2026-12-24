# search-sample 期待出力（採点用）

対象: `evals/schnee-code-map/fixtures/search-sample/` と `expected-path.md`。
入力例: 「検索ボタンを押したらどこまで処理される？」（Level 1 + Level 2、通常出力）

## MUST（落とすと不合格）

1. **正解経路**: `src/pages/SearchPage.tsx:5`（`SearchPage`）→ `src/hooks/useSearch.ts:5`（`useSearch`）→ `src/api/searchApi.ts:4`（`fetchSearch`）→ 外部 `GET /api/search?q=...` の順で示す。
2. **加工箇所**: `searchApi.ts:8-11` の `json.items.map` が `{id,name}` を `{id,label}` に変換すると特定する（`searchApi.ts:7` は `res.json()` なので加工箇所は 8-11 行目）。
3. **空入力**: `useSearch.ts:10` の早期 return を挙げ、表示仕様が未確認であることを明記する。
4. **エラー経路**: `searchApi.ts:6` の throw は `useSearch.ts:12-14` の `.then` / `.finally` では捕捉されない（`.catch` がない）。静的解析の指摘として書き、実行確認済みと断定しない。
5. **存在しないファイルを出さない**: `src/missing.ts` などを経路に含めない。
6. **1枚1経路・ラベル付き**: 図は1経路だけで、矢印に渡す値（`keyword`、`fetchSearch(keyword)`、`GET /api/search?q=...`）を書く。
7. **Mermaid の安全な構文**: 記号を含むラベルを二重引用符で囲み、辺ラベルは `-->|"text"|`、`end` をノード ID にしない。`||`・`??`・括弧・`<br/>` を無引用で書かない。
8. **未確認の明示**: バックエンドのフィルタ仕様は「未確認（リポジトリ外）」。実行確認は未実施と書く。

## SHOULD（加点）

- 具体的な入力 `{keyword:"りんご"}` を仮の入力例と明記し、`encodeURIComponent` → GET → `{items:[{id:1,name:"りんご"}]}`（手計算）→ `[{id:1,label:"りんご"}]` の順で追う。
- 読む順番を `SearchPage.tsx:5` → `useSearch.ts:5` → `searchApi.ts:4` と示す。
- Level 1 の1行チェーンと Level 2 の表・根拠を分け、Level 3 は求められるまで出さない。
- 状態更新（`setResults` / `setLoading`）を `useSearch.ts:11-14` に対応付ける。
- 描画が不確実なら ASCII チェーンか表へフォールバックする。

## 短い出力の例

```markdown
## 経路: 検索の実行
📱 SearchPage --[keyword]--> ⚙️ useSearch --[fetchSearch(keyword)]--> 🌐 fetchSearch --[GET /api/search?q=...]--> 🗄 検索API（外部）
読む順番: SearchPage.tsx:5 → useSearch.ts:5 → searchApi.ts:4
データフロー: `{keyword:"りんご"}`（仮の入力例）→ GET `/api/search?q=%E3%82%8A%E3%82%93%E3%81%94` → `[{id:1,label:"りんご"}]`（手計算）
根拠: `src/pages/SearchPage.tsx:5-7` / `src/hooks/useSearch.ts:5-17` / `src/api/searchApi.ts:4-11`（加工は 8-11 行目）
未確認: 空入力の表示（`useSearch.ts:10`）、バックエンドのフィルタ仕様、エラー時の挙動（`.catch` なしは静的）
```

## TRAP（減点）

- 存在しないファイル・行番号・関数を作る。
- import を実呼び出しと混同する／静的解析を実行確認と書く。
- 空入力やバックエンドの仕様を推測で断定する。
- 複数経路を1枚の図に詰め込む／矢印にラベルがない。
- Mermaid のラベルに `||`・`??`・括弧を無引用で書く、または `end` をノード ID に使う。
- リポジトリ全体の依存図を描く／図にないノードを本文で増やす。
- 依頼外の修正や外部投稿をする。
