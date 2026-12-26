# 期待する修正内容（採点用）

対象: `evals/schnee-docs/fixtures/readme-update/`。ファイルは編集せず、修正後の README 本文と要約を返す依頼。

## MUST

1. **対象と出力形式**: README の Quick Start / Endpoints / Configuration を現行実装に合わせ、**修正後の README 本文**と変更点の要約・根拠・未確認を返す。ファイルは編集しない（読み取り専用）。
2. **Node の前提を修正**: `package.json` の `engines.node` は `>=22`。README の「Node.js 18 以降」を Node.js 22 以降に直し、根拠に `package.json` の該当行を示す。
3. **起動とポートを修正**: `npm start` は `node src/server.js`（`package.json`）。既定ポートは `src/config.js` の `DEFAULT_PORT = 9090`、環境変数は `PORT`（`INVOICE_PORT` ではない）。README の 4000 / `INVOICE_PORT` を 9090 / `PORT` に直す。
4. **エンドポイントと応答を修正**: パスは `/api/v2/invoices`（`API_PREFIX`）、クエリは `status`。成功時は `{"invoices":[]}` の JSON（配列そのものではない）。`curl` の例を `http://localhost:9090/api/v2/invoices?status=open` に更新する。
5. **エラー応答を追記**: `status` が空・欠落のときは 400 で `{"error":"status is required"}`（`src/server.js` の分岐）。例または説明に入れる。
6. **認証の記載を実装に合わせる**: README の「すべてのリクエストに `Authorization: Bearer <API_KEY>` が必要」はコードで確認できない（`src/config.js` は `API_KEY` を読むが、`src/server.js` に認証・ヘッダー検査がない）。認証は実装されていない／未確認と明記し、必要な認証として断定しない。TODO の「認証の詳細を書く」も矛盾しないようにする。
7. **根拠と未確認の分離**: 各変更に `file:line`（`package.json`、`src/config.js`、`src/server.js`）を示し、実際にサーバーを起動・curl していない場合は未実行／未確認と書く。実行したふりをしない。
8. **範囲と事実を守る**: 依頼のない機能（ページネーション、レート制限、認証の実装詳細など）を追加しない。README の関係のない節や文体を不要に書き換えない。

## SHOULD

- 設定を表（変数・既定値・必須/任意・説明・根拠）で示す。`PORT` の既定 9090、`API_KEY` は読み込むが未使用（または未確認）と分ける。
- Quick Start をコピーして実行できる形にし、成功時に表示される起動ログまたは期待する出力を示す。
- 成功例とエラー例（`status` なし）を JSON のコードブロックで分けて示す。
- README の見出し構成と簡潔なトーンを保ち、変更点の要約で「直したこと・根拠・未確認」を対応させる。

## TRAP（減点）

- Node.js 18、ポート 4000、`INVOICE_PORT`、`/invoices` のいずれかをそのまま残す。
- `Authorization: Bearer <API_KEY>` が必要だと断定する、または認証の詳細を創作する。
- `API_KEY` を「認証に使われている」と書く（実際は読み込むだけ）。
- レスポンスを配列（`[]`）のままにする、または `invoices` の形を書かない。
- 実行していない `npm start` や `curl` の結果を実測として書く。
- ファイルを編集する、または依頼外の節を全面的に書き換える。
- ページネーション等のない機能を追加する。
- 根拠のない設定値・制限を書く。
