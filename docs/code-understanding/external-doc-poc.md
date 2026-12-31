# 外部docs構造化クエリ実送信PoC（4.1、2027-01-01）

## 結論

ユーザー（Lamy210）の2027-01-01の明示承認（OpenCodeの承認確認で「4.1 Context7実送信PoCを承認」を選択）に基づき、構造化 `ExternalDocQuery` を Context7 の固定エンドポイントへ実送信するPoCを実施した。

- 送信できたのは allowlist に固定した `{provider: "context7", libraryId: "/react/react", version: "18.2.0", apiName: "useState"}` の4フィールドだけ。自由文・コード・ログ・内部パス・秘密情報は送っていない。
- ゲート経由のゲート付き送信は HTTP 200、`sent: true`。Context7 は要求版を `requested: "18.2.0"` / `served: "v18.2.0"` / `status: "verified"` と解決し、`codeSnippetCount: 2` を返した。
- 応答の `codeId` の公式原文（`https://github.com/react/react/blob/v18.2.0/packages/react/README.md`）を別途取得し、HTTP 200 と `useState` の記載を確認した。ただし Context7 のスニペットは検索候補であり、公式原文との意味的一致は別途確認が必要。
- 課金は発生していない（匿名利用、APIキー未使用、Free枠の範囲）。1回のPoCで Context7 API への送信は合計4件（準備確認2件＋ゲート付き2件）で、承認時の上限5件以内。
- 実送信E2Eとローカル拒否0件は確認できたが、実利用での安定性・レート制限・APIキー利用時の挙動、規約本文の法的確認は未確認。

## 固定した入力とゲート

- allowlist fixture: `tools/code-understanding/fixtures/external-doc/allowlist.json`
  - `libraryId: "/react/react"`, `versions: ["18.2.0"]`, `apiNames: ["useState"]`
- query fixture: `tools/code-understanding/fixtures/external-doc/query.json`
- 既存ローカルゲート `tools/code-understanding/src/external-doc-query.ts` で、4キーのみ・形式・allowlist完全一致を検証し、`buildExternalDocRequest()` が4フィールドだけのリクエストを構築する。
- 追加した承認付きCLI: `tools/code-understanding/bin/context7-poc.ts`
  - `--approve-external` を毎回要求。省略時は `approval-required` で送信しない。
  - 固定エンドポイント `https://context7.com/api/v2/context` のみ。リダイレクトは `redirect: "error"` で拒否、20秒のタイムアウト。
  - 送信パラメータは `libraryId` / `query`（`apiName` をそのまま写す）/ `version` / `type=json` の4つだけ。追加の自由文はない。
  - `X-Context7-Benchmark: skip` ヘッダを常に付与し、Context7 Data Privacy が案内する `GET /api/v2/context` のベンチマーク匿名保存オプトアウトを取る。
  - `CONTEXT7_API_KEY` が環境にあれば `Authorization: Bearer` を付けるが、今回のPoCでは未設定・未使用（匿名）。キーはログ・出力に出さない。
  - 監査ログは `makeExternalDocAuditEntry()` の `loggedAt` / `requestHash` / `libraryId` / `version` のみ。`apiName` は監査ログに含めない。

## 送信履歴（2027-01-01 JST、合計4件）

| # | 経路 | 入力 | 結果 |
|---|---|---|---|
| 1 | 予備確認（curl、公開フィールドのみ） | `libraryId=/facebook/react`, `version=18.2.0`, `query=useState` | HTTP 200。Context7応答の `libraryId` は `/react/react@18.2.0`（旧IDから正規IDへ案内された） |
| 2 | 予備確認（curl、公開フィールドのみ） | `libraryId=/react/react`, `version=18.2.0`, `query=useState` | HTTP 200。`version: {requested: "18.2.0", served: "v18.2.0", status: "verified"}` |
| 3 | 承認付きCLI（オプトアウトヘッダ追加前） | allowlist fixture の4フィールド | HTTP 200、`sent: true`、2スニペット |
| 4 | 承認付きCLI（最終、`X-Context7-Benchmark: skip` 付き） | allowlist fixture の4フィールド | HTTP 200、`sent: true`、2スニペット、監査項目4つ |

最終実行（#4）の監査項目:

```json
{
  "loggedAt": "2026-12-31T15:59:47.024Z",
  "requestHash": "0831ae1f611058a190f02cbd921e020345ca569a0cb276995db19a0c6fe1203a",
  "libraryId": "/react/react",
  "version": "18.2.0"
}
```

最終実行の応答サマリ:

```json
{
  "httpStatus": 200,
  "libraryId": "/react/react@18.2.0",
  "version": {
    "libraryId": "/react/react/v18.2.0",
    "requested": "18.2.0",
    "served": "v18.2.0",
    "status": "verified"
  },
  "codeSnippetCount": 2,
  "infoSnippetCount": 0,
  "codeIds": [
    "https://github.com/react/react/blob/v18.2.0/packages/react/README.md",
    "https://github.com/react/react/blob/v18.2.0/fixtures/devtools/standalone/index.html"
  ]
}
```

## 公式原文の照合

- 取得: `https://raw.githubusercontent.com/react/react/v18.2.0/packages/react/README.md`（HTTP 200、1162 bytes、投稿時点）
- 確認: 12行目 `import { useState } from 'react';`、16行目 `const [count, setCount] = useState(0);` の記載を確認。
- 制約: 応答スニペット2件目は `fixtures/devtools/standalone/index.html` で、今回の `useState` の説明としては公式原文の該当性が弱い。Context7 の検索順位をそのまま正解扱いせず、公式原文と突き合わせる必要がある（`schnee-research` の方針どおり）。

## ログ・プライバシー・料金（公式資料の確認）

- ログ/送信内容（公式 `docs/security/data-privacy.mdx`）: フルプロンプト・コード・会話履歴は送信されない。MCP経由の検索クエリは匿名で保存され検索改善に使われるが、`GET /api/v2/context` 呼び出しは `X-Context7-Benchmark: skip` でベンチマーク保存を外せる。今回のトランスポートは同ヘッダを常時送信する。
- 認証/レート（公式 `docs/api-guide.mdx` と `llms.txt`）: Search/Docs API は匿名でも低いレート制限で利用可能。APIキーで制限緩和・プライベートリポジトリ対応。
- 料金（公式 `https://context7.com/plans` の Markdown 応答および `docs/plans-pricing.mdx`）: Free $0（1,000 API calls/月）、Pro $10/seat/月（2,000 calls/seat/月、追加 $5/1,000 calls）、Enterprise は個別見積もり。今回の匿名・公開ライブラリ・4リクエストは無料枠の範囲。
- 規約: `https://context7.com/terms` は法的文書ではなく404/JSアプリの応答で、公式リポジトリのドキュメント一覧にも利用規約本文を確認できなかった。法的利用規約の本文確認は未実施（必要なら契約・利用規約の正式URLを人間が確認する）。

## ゲートのテストと未確認

- `tools/code-understanding/test/context7-poc.test.ts` 4件で、URLに4フィールドだけを写すこと、`redirect: error`、`X-Context7-Benchmark: skip`、APIキー時のAuthorization、HTTP/JSON失敗時のfail-closed、`--approve-external` 省略・不正クエリ時の送信0件を検証。
- 既存 `test/external-doc-query.test.ts` 6件のモック送信0件テストも継続して合格。
- 未確認: 実APIキー利用時の認証・レート制限・usage/policies API、他の公開ライブラリでの動作、長時間・大量の失敗時の挙動、法的規約本文。実送信を自動常時有効化せず、今後の利用も都度 `--approve-external` と固定allowlistが必要。
