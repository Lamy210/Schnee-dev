---
name: schnee-review
description: "Review diff: PRや差分のコードレビュー、LGTMしてよいかの判断、規約に反する欠陥の確認に使う。TypeScript / JavaScript / React も対象。「このPRマージして大丈夫？」「前回から変わったところだけ」「必須修正と疑問を分けて」が代表例。完了条件と成果物の照合だけ（schnee-finish）、返信文の下書き（schnee-reply）、コードの意味の解説（schnee-learn）、既存規約との一貫性の分類だけ（schnee-consistency）なら使わない。"
---

# 差分と承認判断

変更を「良し悪し」ではなく「安全に届けられるか」で見る。指摘の数ではなく、本当に直すべき問題を高精度に当てる。
- **対象**: PR・差分のコードレビュー、マージ可否の判断、既存規約との差の確認。
- **非対象**: 受入条件だけの完了判定（schnee-finish）、既存実装との一貫性の分類（schnee-consistency）、原因調査（schnee-debug）、意味の解説（schnee-learn）。

通常のレビューはこの本文で完結する。PR・マージ可否まで踏み込む場合は [references/review-protocol.md](references/review-protocol.md) を併読する（規約 §2、CI §23-25、判定 §30、再レビュー §33）。テンプレートが食い違う場合は本文を正とする。

## 発動する例

- 「この PR マージして大丈夫？ TypeScript の変更を見て」
- 「前回から変わったところだけ再レビューして」
- 「この React コンポーネントの差分、必須修正と疑問を分けて」
- 「この差分のテストは本当に regression を捕まえている？ 既存の規約に合わない箇所はない？」

## 1. 対象を確定する

- PR / base / head / commit / changed files / diff / PR説明 / 関連 Issue / 既存コメント / CI を揃え、PR のタイトルと説明は差分と一致するか確認する。
- 読めない・足りない場合は、不足資料を示して `UNABLE TO DETERMINE` として保留する。
- リポジトリのルール（README / CONTRIBUTING / AGENTS.md / CLAUDE.md / CODEOWNERS / docs / ADR / linter・formatter / テスト規約 / CI / ブランチ・コミット規約）を読み、一般論より優先する。ルール自体に重大な問題があれば別途指摘する。

## 2. 変更意図をつかむ

Intended Change / Current Behavior / New Behavior / Motivation / Scope / Out of Scope を、コミット・Issue・docs・周辺コードから裏付ける。分からないまま推測で進めない。

## 3. 周辺を追う

呼び出し元・呼び出し先・interface・service・DB・migration・validator・cache・job・設定・テストを辿り、1行だけ見て判断しない。変更がどこから呼ばれ、どこへ影響するかを追う。

## 4. 観点を確認する

| 観点 | 見ること |
|---|---|
| Correctness | 条件・境界・null・空・重複・例外・状態遷移・transaction・順序・時刻・丸め・部分失敗 |
| Regression | API・シグネチャ・既定値・validation・error・path・format・schema・sort・response・依存 |
| Architecture | 責務分離・依存の向き・層違反・domain/infrastructure 漏れ・循環・重複 |
| Contract | request/response・status・error形式・互換性・冪等性・version・pagination・nullable |
| Database | migration・NULL・index・一意制約・外部キー・lock・N+1・rollback・後方互換 |
| Concurrency | race・lost update・二重実行・非原子更新・deadlock・retry との相互作用 |
| Reliability | timeout・retry・backoff・部分失敗・fallback・cleanup・再起動・冪等性 |
| Performance | N+1・不要な計算・blocking I/O・巨大 payload・無限の並列・過剰な往復 |
| Security | 認証・認可・IDOR・tenant/client 分離・injection・XSS・SSRF・path traversal・秘密情報・権限昇格 |
| Observability | log・metric・trace・相関ID・監査・障害時に追えるか |
| Maintainability | 命名・重複・複雑さ・隠れた副作用・magic value・過剰/不要な抽象化・dead code |

- Correctness と Security は常に確認する。Performance・Observability などは変更の性質に応じて絞り、全観点を機械的に埋めない。
- 言語固有の観点は、対象言語があるときだけ references/ を読む。TypeScript / JavaScript（.ts, .tsx, .js, .jsx）→ [references/typescript.md](references/typescript.md)

## 5. 指摘を検証する

1. なぜ問題と思うか / 2. 発生条件 / 3. 実際の call path / 4. 上位層の validation や保証
5. 既存テスト / 6. 仕様上意図された挙動か / 7. 可能なら再現

- 検証していないものを「バグ」と断定しない。
- False Positive も記録する。誤検知を隠す方が問題になる。

## 6. 分類する

| 分類 | 意味 |
|---|---|
| Confirmed | 実際に問題と確認した |
| Likely | 可能性が高いが完全な再現は未 |
| False Positive | 調べたら問題ではなかった |
| Intentional | 仕様・設計として意図されている |
| Suggestion | 問題ではないが改善案 |
| Unknown | 情報不足 |

| Severity | 意味 |
|---|---|
| Blocker | マージ不可（データ破壊・security・production outage・大規模 regression・contract 破壊・migration 失敗） |
| High | 高確率で実害 |
| Medium | 条件次第 |
| Low | 軽微だが修正価値あり |
| Nit | 本質的でない |

- Confidence（High / Medium / Low）を Severity と別に付ける。
- 未処理の async エラーでリクエストがハングしうる、認可・テナント分離が崩れる、本番停止につながる、などは Blocker / High として扱う。
- 必須修正と任意提案を混ぜない。

## 7. 指摘を書く

各指摘に: Severity・分類・Confidence・位置（file / function / line）・問題・根拠・発生条件・影響・誤検知の確認方法・修正案・副作用・必要なテスト。
- 重要な問題を先に。件数を稼がない。
- 好みだけの指摘は出さない。出すなら maintenance / correctness の具体的な理由を添える。

## 8. テストをレビューする

- **この実装にバグを埋め込んだら、このテストは落ちるか。**
- 正常系・異常系・境界値・状態遷移・regression を見る。weak test: assertion がない/弱い、実装と同じロジックで期待値を作る、mock しすぎ、snapshot だけ、happy path だけ。
- mutation 的に考える: `>` を `>=`、条件の反転、戻り値の変更、validation の削除で落ちるか。

## 9. 出力する（通常は下の13項目。詳細は根拠と再現手順を足す）

1. 結論（1行）/ 2. 変更の概要 / 3. 良い点（無理に褒めない）/ 4. 必須の指摘（なければ「なし」）/ 5. 任意の指摘 / 6. 誤検知として確認したもの / 7. テストの評価
8. CI の解釈 / 9. 回帰・副作用の分析 / 10. 推奨する修正（優先順）/ 11. マージ判定 / 12. Confidence（High / Medium / Low）/ 13. 未確認・残るリスク

| 判定 | 意味 |
|---|---|
| APPROVE | 重大な問題なし |
| APPROVE WITH NON-BLOCKING COMMENTS | マージ可。改善は後続可 |
| REQUEST CHANGES | 修正後にマージ |
| BLOCK | 重大な問題がありマージ不可 |
| UNABLE TO DETERMINE | 証拠不足。不足資料を列挙 |

資料が足りない場合は yes/no に押し込まず `UNABLE TO DETERMINE` にする。末尾に「確認済み／未確認」を1行ずつ残す。構造が変わる差分は、変更前→変更後の流れを1経路の図で1枚添える。

## 終了条件

- 判定（APPROVE / APPROVE WITH NON-BLOCKING COMMENTS / REQUEST CHANGES / BLOCK / UNABLE TO DETERMINE）と根拠があり、必須修正・任意の指摘・誤検知・テスト評価・未確認が分かれている。
- 新しい重大な見落としが無い。未確認を残す場合は不足資料と次の一手を書いている。

## CI の見方

- required checks が揃って成功しているか（skipped / cancelled を見る）。失敗は base ブランチでも起きるか、ローカルで再現するか。
- 「flaky」と言うなら根拠を示す（履歴・timing・共有状態・外部依存）。rerun が通っただけでは足りない。

## 再レビュー

前回から変わった差分だけを見ない。最初の問題は解消したか / workaround ではないか / 新しい問題を作っていないか / テストは本当に regression を捕まえるか / 不要な変更が増えていないか / API・behavior を意図せず変えていないか。

- **証拠**: 主張には file:line、コマンド出力、再現手順のどれかを添え、推測と未確認は明記する。既存の規約は原文を引用し、類似箇所と区別する。

## 連携先と references

- PR・マージ可否の詳細な手順 → [references/review-protocol.md](references/review-protocol.md)（PR 全体・マージ判断のとき）
- TS/JS の観点 → [references/typescript.md](references/typescript.md) ／ 前後trace・潜在問題・再発防止 → [references/diff-trace-and-regression.md](references/diff-trace-and-regression.md)
- 権限・secret・外部照会・部分出力 → [references/safety-and-permissions.md](references/safety-and-permissions.md)（機密・許可・未確認を扱うとき）
- 完了判定・提出証拠 → schnee-finish / 一貫性だけ → schnee-consistency / 原因調査 → schnee-debug / テスト設計 → schnee-test / 範囲の仕分け → schnee-scope

## 権限・副作用

- レビューは読み取り専用。コード・テスト・設定を書き換えない。PR へのコメント投稿・承認・マージは依頼されたときだけ行う。
- 秘密情報・顧客データを指摘や出力に貼らない（file:line で示す）。

## アンチパターン

- CI が緑でも正しいとは限らない。赤でも今回の変更が原因とは限らない。PR 説明や AI の指摘も無条件に信じない。
- 一度決めたことを同じ根拠で蒸し返さない。最新技術の導入自体を目的にしない。テストがあることとバグを検出できることは別。
- 修正案が新しい問題を生まないか確認する。指摘の数を稼ぐ。好みを必須修正にする。

## 例

**正常**: 空入力の検証追加。仕様に「空入力は 400」の明記あり。差分・400 応答の実測・空入力テスト1件を確認し、`REQUEST CHANGES`（必須1件・任意2件）と判定する。
**境界**: 空入力の期待が仕様に未記載、テストは0件。バグと断定せず `UNABLE TO DETERMINE` とし、不足資料（期待動作の仕様）を1つ示す。
**情報不足**: 「このPRマージして大丈夫？」で差分が未共有。差分とテスト結果を求めて `UNABLE TO DETERMINE` とし、推測で LGTM しない。
