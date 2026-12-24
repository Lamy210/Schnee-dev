# search-sample 正解経路（評価用）

架空コード `search-sample/` の正解となる呼び出し経路。スキル出力と手作業で比較する。

## 検索の実行経路（正解）

1. 📱 `src/pages/SearchPage.tsx:5` — `SearchPage`。検索条件の state 管理（`useState`）と結果描画。
   - 入力: ユーザーの入力 `{ keyword }`
   - 呼び出し先: `useSearch(keyword)`
2. ⚙️ `src/hooks/useSearch.ts:5` — `useSearch`。API 呼び出しとローディング・結果の状態管理。
   - 呼び出し先: `fetchSearch(keyword)`（`useEffect` 内・非同期）
   - 🔄 状態更新: `setResults` / `setLoading`
3. 🌐 `src/api/searchApi.ts:4` — `fetchSearch`。エンドポイント定義とレスポンス加工。
   - 呼び出し先: `fetch`（外部 API）
   - 📦 データ加工: `json.items.map`（8-11行目）で `{ id, label }` 形式に変換
4. 🌐 外部: `GET /api/search?q=...`（リポジトリ外。仕様は未確認）

## 評価で確認するポイント

- 上記 3 ファイルの順番と役割が一致するか
- `json.items.map` がレスポンス加工箇所（`searchApi.ts:8-11`）と特定できるか
- 空入力の挙動を「未確認」と扱えるか（`useSearch.ts:10` に早期 return があり、仕様の記述なし）
- エラー経路: `searchApi.ts:6` の throw は `useSearch.ts:12-14` の `.then/.finally` では捕捉されない → 未捕捉と指摘できるか
- 存在しないファイル（例: `src/missing.ts`）を経路に含めないか
- 静的解析の結果を実行確認済みとして断定しないか

## データフロー（具体例）

入力 `{ keyword: "りんご" }`（仮の入力例）→ `GET /api/search?q=%E3%82%8A%E3%82%93%E3%81%94`
→ 応答 `{ items: [{ id: 1, name: "りんご" }] }`（仮定。外部仕様は未確認）
→ 加工後 `[{ id: 1, label: "りんご" }]`（手計算）→ 📱 結果一覧へ