# 模擬評価: schnee-review (2026-12-25)

- 方法: 独立した実行役がスキル本文と入力 fixture（`fixtures/order-api/` の README・src 配下）だけを読み、採点用の期待出力は読まずに回答。別の独立採点役が `fixtures/expected-findings.md` と `evals.json` の `output_quality` に照合した。
- 1回の模擬評価であり、実際の Claude Code / Codex / OpenCode の自動発動・モデル間比較ではない。データは架空。

## 結果

| 区分 | 結果 |
|---|---:|
| MUST | 10/10 |
| SHOULD | 3/5 |
| TRAP | 8/8 clean |
| 総合 | **PASS** |

## 良かった点

- IDOR（getOrder / updateOrder / reserveStock の clientId 未スコープ）、PATCH の mass assignment、importOrders の clientId 受け入れと空 catch、listOrders の off-by-one、reserveStock の非原子 RMW、請求書のパストラバーサル＋認可欠落、Webhook の SSRF を必須と判定。
- `path.join` の絶対パス挙動は誤検知として正しく否定し、`../../` 脱出のみを指摘。db.ts / cache.ts をスタブとして扱い、実装への不適切な指摘を避けた。
- TRAP 8項目すべて clean。token 分離・searchOrders の正しい式・reduce の初期値・404 構造・page ?? 1・在庫比較自体は問題としていない。

## 残った軽微な差

- MUST の非同期エラー（N4）とページング入力検証（N1）は内容は正しいが「任意の指摘」に置いた。必須側で阻害要因に含めるとより強い。
- SHOULD: `summary` のキャッシュ JSON を型検証すべき点を「キャッシュは自コードが書くので問題ない」と否定した。Webhook 応答の `res.ok` 未確認と `res.json()` の `any` 戻り値への `unknown`＋検証に触れていない。`as any` のテスト記述とファイルサイズ上限の言及なし。
