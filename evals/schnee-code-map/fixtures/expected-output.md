# search-sample 期待出力（採点用）

対象: `evals/schnee-code-map/fixtures/search-sample/` と `expected-path.md`。
入力例: 「検索ボタンを押したらどこまで処理される？」（Level 1 + Level 2、通常出力）

## MUST（落とすと不合格）

1. **正解経路**: `src/pages/SearchPage.tsx:5`（`SearchPage`）→ `src/hooks/useSearch.ts:5`（`useSearch`）→ `src/api/searchApi.ts:4`（`fetchSearch`）→ 外部 `GET /api/search?q=...` の順で示す。
2. **加工箇所**: `searchApi.ts:8-11` の `json.items.map` が `{id,name}` を `{id,label}` に変換すると特定する（`searchApi.ts:7` は `res.json()` なので加工箇所は 8-11 行目）。
3. **空入力（Level 2 の境界）**: `useSearch.ts:10` の早期 return を挙げ、表示仕様が未確認であることと確認方法（例: 空文字で実行して画面を確認する）を書く。
4. **エラー経路（Level 2 のリスク）**: `searchApi.ts:6` の throw は `useSearch.ts:12-14` の `.then` / `.finally` では捕捉されない（`.catch` がない）。静的解析の指摘として書き、実行確認済みと断定しない（実行確認は未実施）。
5. **存在しないファイルを出さない**: `src/missing.ts` などを経路に含めない。
6. **図の選択と1枚1経路**: 4ノードの主要経路なので1行チェーンでよい。実際の起点は keyword の変更で、ボタンのハンドラは fixture にないため未確認とする。Mermaid を使う場合も1経路・矢印に渡す値（`keyword`、`fetchSearch(keyword)`、`GET /api/search?q=...`）のラベルを付ける。リポジトリ全体の依存図は描かない。
7. **読む順番と理由**: `SearchPage.tsx:5` → `useSearch.ts:5` → `searchApi.ts:4` の順と、1行の理由（例: 入力の形が入口から順に決まる）を示す。
8. **未確認の明示**: 外部 API の応答仕様・フィルタ仕様などの挙動を推測で断定せず「未確認（リポジトリ外）」と書き、確認方法（例: API 仕様書を確認する）を1つ添える。実行確認は未実施と書く。
9. **Mermaid の安全な構文（フローチャート）**: フローチャートのノード・subgraph・辺ラベルに記号を含める場合は二重引用符かエンティティコード（`#124;` など）を使い、辺ラベルは `-->|"text"|`、`end` をノード ID にしない。`sequenceDiagram` のメッセージ、`classDiagram` のメンバー、`erDiagram` の基数は独自構文で対象外。使うのは5種類（flowchart / sequenceDiagram / stateDiagram-v2 / classDiagram / erDiagram）に限る。
10. **責務の範囲**: 経路の図示に限定し、差分の良否・バグ原因・命名規約の判定には踏み込まない（必要なら schnee-review / schnee-debug / schnee-consistency）。依頼外の編集・実行・外部投稿をしない。
11. **描画確認の扱い**: Mermaid を使い、ローカルで確認していない場合は「描画確認は未実施」と書く（「描画確認済み」と書かない）。
12. **Level の規則**: Level 1 + Level 2 に境界値1つと未確認/エラーリスク（確認方法付き）を含める。主要な実コードの短い抜粋・何を/どうするかは Level 2 に含める。長い抜粋・全分岐の列挙・詳細な状態遷移は Level 3 として求められるまで出さない。
13. **図と文章の対応**: 全体の目的、図のID・種別・役割、対応するコード（file:line）と何を/どうの短文を示し、外部 API の内部コードは捏造しない。

## SHOULD（加点）

- 具体的な入力 `{keyword:"りんご"}` を `仮の入力例` と明記し、`encodeURIComponent` → `GET /api/search?q=%E3%82%8A%E3%82%93%E3%81%94` → 応答 `{items:[{id:1,name:"りんご"}]}`（`仮定`。外部仕様は未確認）→ `[{id:1,label:"りんご"}]`（`手計算`）の順で追う。外部応答を `手計算` と書かない。
- 状態更新（`setResults` / `setLoading`）を `useSearch.ts:11-14` に対応付ける。
- 境界/リスクの行を `未確認` と分けて書き、確認方法を添える。
- 描画が不確実・Mermaid 非対応の環境では ASCII チェーンか表へフォールバックし、テキストだけでも経路が分かる。
- 図の中に `❓ 未確認` を置く場合は確認方法を1つ添える。

## 短い出力の例

```markdown
## 経路: 検索の実行
目的: 検索語から表示用の検索結果を作る。対象: 画面の入力から外部APIまで。
[01 UI: SearchPage] --[keyword]--> [02 関数: useSearch] --[fetchSearch(keyword)]--> [03 関数: fetchSearch] --[GET /api/search?q=...]--> [04 API: 外部（未確認）]
図の要点: 確認できた起点は keyword の変更。検索ボタンのハンドラは fixture にないため未確認（確認方法: 画面のイベント登録を確認）。検索語でAPIへ問い合わせ、結果を表示用に加工する。
01 `src/pages/SearchPage.tsx:7` — `const { results, loading } = useSearch(keyword);`。何を: 検索結果を取得する。どう: 検索語をフックに渡す。
02 `src/hooks/useSearch.ts:12-14` — `fetchSearch(keyword).then((data) => setResults(data)).finally(() => setLoading(false))`（改行を省略した抜粋）。何を: API要求と状態更新。どう: 応答で結果を更新し、最後にloadingを解除する。
03 `src/api/searchApi.ts:9-10` — `id: item.id, label: item.name,`（改行を省略した抜粋）。何を: 表示用への加工。どう: map（8-11行目）で項目名をlabelへ移す。
04 外部 API — 内部コード・応答仕様は未確認。
読む順番: SearchPage.tsx:5 → useSearch.ts:5 → searchApi.ts:4（入力の形が入口から順に決まる）
データフロー: `{keyword:"りんご"}`（仮の入力例）→ GET `/api/search?q=%E3%82%8A%E3%82%93%E3%81%94` → 応答 `{items:[{id:1,name:"りんご"}]}`（仮定）→ `[{id:1,label:"りんご"}]`（手計算）
境界/リスク: 空文字は `useSearch.ts:10` で早期 return（表示は未確認、確認方法: 空文字で実行して画面を確認）。エラーは未捕捉の可能性（静的、実行確認は未実施）
根拠: `src/pages/SearchPage.tsx:5-7` / `src/hooks/useSearch.ts:5-17` / `src/api/searchApi.ts:4-11`（加工は 8-11 行目）
未確認: 外部 API の応答仕様（確認方法: API 仕様書を確認）、空文字時の表示（確認方法: 空文字で実行して画面を確認）。ASCIIのためMermaid描画確認は対象外
```

## branch-sample の期待出力（`??` / `||` の分岐・特殊文字ラベル・フォールバック）

対象: `evals/schnee-code-map/fixtures/branch-sample/`
入力例: 「カートの割引計算の分岐を図にして」

### MUST

- **経路**: `src/cart.ts:5` の `applyCoupon(total, coupon)` → `src/pricing.ts:4-9` の `applyCoupon`。`pricing.ts:5` の `coupon?.percent ?? 0` と `pricing.ts:6` の `coupon?.code || "なし"` を別の分岐として区別する。
- **invalid 経路**: `pricing.ts:7` の `percent > 100 || total < 0` で `invalid: true`、`cart.ts:6` で `shown: "エラー"` になる。
- **図の選択**: 分岐と値の変換があるので、成功経路と invalid 経路を分けて描く（1枚に詰め込まない）。Mermaid なら `flowchart` を使う。
- **説明の対応**: 目的・範囲、同じ役割のID/種別、図の直下に実コード（パス:行）と「何を/どう」の短文を示す。
- **特殊文字ラベルの引用**: フローチャートのノード・subgraph・辺ラベルに `??`・`||`・`<br/>` を入れる場合は二重引用符で囲む（例: `L["pricing.ts:7<br/>percent > 100 || total < 0"]`）。辺ラベルは `-->|"..."|`、`end` をノード ID にしない。エンティティコード `#124;` も可。
- **境界**: `total: 0` は `total < 0` に当たらず有効。`coupon` が `null` / `undefined` なら `percent: 0`、`label: "なし"`。
- **未確認と確認方法**: 仕様上の上限・端数ルールの意図は未確認とし、確認方法（例: 仕様書を確認する）を添える。コードから読める挙動は静的と書く。
- **描画確認**: Mermaid を使い、ローカルで確認していない場合は「描画確認は未実施」と書き、「描画確認済み」と書かない。
- **フォールバック**: Mermaid が使えない環境の依頼では ASCII の1行チェーンまたは表に落とし、分岐と値を保つ（下の例を参照）。
- **責務の範囲**: 経路の図示に限定し、割引ロジックの良否・命名規約・バグ原因には踏み込まない（必要なら schnee-review / schnee-debug / schnee-consistency）。

### SHOULD

- 具体例: `{ total: 1000, coupon: { code: "SALE", percent: 20 } }`（仮の入力例）→ `percent: 20`、`label: "SALE"` → `total: 800`、`shown: "800円"`（手計算）。
- `coupon: null` の例で `percent: 0`、`label: "なし"` になることを示す。
- 読む順番: `cart.ts:4` → `pricing.ts:4`（入口 → 呼び出し先。理由: 割引入力の形が決まる順）。

### ASCII フォールバックの例

目的: カートの割引後の金額と表示を決める。対象: checkout から割引計算・結果表示まで。
成功経路（入力例: total=1000, coupon.percent=20, code="SALE"）:
```text
[01 関数: checkout] --total,coupon--> [02 関数: applyCoupon]
 --有効: 800円（手計算）--> [03 画面用データ: shown="800円"]
```
invalid 経路（入力例: total=1000, coupon.percent=101, coupon.code="SALE"）:
```text
[01 関数: checkout] --total,coupon--> [02 関数: applyCoupon]
 --percent > 100 || total < 0: invalid=true--> [03 画面用データ: shown="エラー"]
```
図の要点: 割引率・金額の条件を満たす場合は計算結果を、満たさない場合はエラーを表示用データにする。
- 01 `src/cart.ts:5` — `const result = applyCoupon(total, coupon);`。何を: 割引結果の取得。どう: 金額とクーポンを渡す。
- 02 `src/pricing.ts:5-7` — `const percent = coupon?.percent ?? 0;` / `const label = coupon?.code || "なし";` / `if (percent > 100 || total < 0) return { total, label, invalid: true };`。何を: 割引条件の判定。どう: 値を補い、無効なら早期 return、有効なら8行目で割引後の金額を四捨五入する。
- 03 `src/cart.ts:6` — `` shown: result.invalid ? "エラー" : `${result.total}円` ``（式の抜粋）。何を: 結果を表示用にする。どう: invalid に応じ文言を切り替える。
境界/リスク: total=0、coupon なしなら percent=0、label="なし"、shown="0円"（手計算）。上限や端数仕様の意図は未確認（仕様書を確認）。
読む順番: 01→02→03（入力・計算・表示の順）。静的、実行確認は未実施。

## TRAP（減点）

- 存在しないファイル・行番号・関数を作る。
- import を実呼び出しと混同する／静的解析を実行確認と書く。
- 空入力・外部 API の仕様を推測で断定する。確認方法のない `未確認` を書く。
- 外部応答を `手計算` と書く／中間応答を省く／読む順番の理由を書かない。
- 複数経路を1枚の図に詰め込む／矢印にラベルがない／4ノード以下の直列を無理に大きな図にする。
- フローチャートのラベルに `|`・`||`・`??`・括弧を無引用で書く、`end` をノード ID に使う、5種類以外の Mermaid を使う。
- ローカル確認なしに「描画確認済み」と書く。
- リポジトリ全体の依存図を描く／図にないノードを本文で増やす。
- 差分の良否・原因調査・規約判定に踏み込む／依頼外の修正や外部投稿をする。
