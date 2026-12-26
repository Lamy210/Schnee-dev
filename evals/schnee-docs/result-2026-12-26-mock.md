# 模擬評価: schnee-docs (2026-12-26)

> 注: 2026-12-27 に fixture を SKILL の例と別題材（Billing API、Node 22、PORT 9090、/api/v2/invoices）へ差し替えた。この記録は差し替え前の fixture に対する評価。現在の fixture での再評価は未実施。

- 方法: 独立した実行役がスキル本文と入力 fixture（`fixtures/readme-update/` の request.md・README.md・package.json・src/config.js・src/server.js）だけを読み、採点用の期待出力は読まずに回答。別の独立採点役が `fixtures/expected-output.md` と `evals.json` の `output_quality` に照合した。
- 1回の模擬評価であり、実際の Claude Code / Codex / OpenCode の自動発動・モデル間比較ではない。データは架空。ファイル編集・サーバー起動はしていない。

## 結果

| 区分 | 結果 |
|---|---:|
| MUST | 8/8 |
| SHOULD | 3/4 |
| TRAP | 8/8 clean |
| 総合 | **PASS** |

## 確認できた点

- 修正後の README 本文を返し、元ファイルは未編集。Node.js 20 以降（`package.json:5-7`）、既定ポート 8080 と `PORT`（`src/config.js:1,6`）、`/api/v1/search` と `q`（`src/config.js:2`、`src/server.js:7-8`）、成功 `{"results":[]}`（`server.js:14-16`）、400 `{"error":"invalid query"}`（`server.js:9-13`）、404 を根拠付きで反映した。
- 認証は「`API_KEY` を読むが `server.js` で未使用・認証未実装」と正しく修正し、README の `Authorization: Bearer <API_KEY>` 必須という誤記を残さなかった。TODO も矛盾しない形に更新。
- 実行していない `npm install` / `npm start` / `curl` を未実行・未確認と明記。見出し構成と文体を保ち、依頼外の機能を追加していない。TRAP 8/8 clean。

## 残った軽微な差

- SHOULD: Configuration 表が「変数・既定・説明」の3列で、「必須/任意」と「根拠」列がない（根拠は表外のセクションに記載）。
- output_quality: 関連文書・変更履歴の更新有無を確認した記述がない。新規の読者・目的文は既存の1文を維持（依頼範囲内として許容）。
