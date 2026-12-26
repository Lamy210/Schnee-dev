---
name: schnee-review
description: "Review diff: PRや差分のコードレビュー、LGTMしてよいかの判断、既存規約との違いの確認に使う。TypeScript / JavaScript / React も対象。「このPRマージして大丈夫？」「前回から変わったところだけ」「必須修正と疑問を分けて」が代表例。完了条件と成果物の照合だけ、返信文の下書き、コードの意味の解説なら使わない。"
---

# 差分と承認判断

変更を「良し悪し」ではなく「安全に届けられるか」で見る。指摘の数ではなく、本当に直すべき問題を高精度に当てる。

通常のレビューはこの本文で完結する。PR・マージ可否まで踏み込む場合は [references/review-protocol.md](references/review-protocol.md) を併読する（規約 §2、CI §23-25、判定 §30、再レビュー §33）。テンプレートが食い違う場合は本文を正とする。

## 1. 対象を確定する

- PR / base / head / commit / changed files / diff / PR説明 / 関連 Issue / 既存コメント / CI。
- PR のタイトルと説明を信用せず、差分と一致するか確認する。
- 読めない・足りない場合は、不足資料を示して `UNABLE TO DETERMINE` として保留する。
- リポジトリのルール（README / CONTRIBUTING / AGENTS.md / CLAUDE.md / CODEOWNERS / docs / ADR / linter・formatter / テスト規約 / CI / ブランチ・コミット規約）を読み、一般論より優先する。ルール自体に重大な問題があれば別途指摘する。

## 2. 変更意図をつかむ

- Intended Change / Current Behavior / New Behavior / Motivation / Scope / Out of Scope。
- コミット、Issue、docs、周辺コードから裏付ける。分からないまま推測で進めない。

## 3. 周辺を追う

- 呼び出し元・呼び出し先・interface・service・DB・migration・validator・cache・job・設定・テスト。
- 1行だけ見て判断しない。変更がどこから呼ばれ、どこへ影響するかを追う。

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

1. なぜ問題と思うか
2. 発生条件
3. 実際の call path
4. 上位層の validation や保証
5. 既存テスト
6. 仕様上意図された挙動か
7. 可能なら再現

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
- 正常系・異常系・境界値・状態遷移・regression を見る。
- weak test: assertion がない/弱い、実装と同じロジックで期待値を作る、mock しすぎ、snapshot だけ、happy path だけ。
- mutation 的に考える: `>` を `>=`、条件の反転、戻り値の変更、validation の削除で落ちるか。

## 9. 出力する

1. 結論（1行。最終判定は 11 で確定する） / 2. 変更の概要 / 3. 良い点（無理に褒めない） / 4. 必須の指摘（なければ「なし」） / 5. 任意の指摘
6. 誤検知として確認したもの / 7. テストの評価（不足・本当に検出できるか） / 8. CI の解釈 / 9. 回帰・副作用の分析 / 10. 推奨する修正（優先順）
11. マージ判定 / 12. Confidence（High / Medium / Low） / 13. 未確認・残るリスク

| 判定 | 意味 |
|---|---|
| APPROVE | 重大な問題なし |
| APPROVE WITH NON-BLOCKING COMMENTS | マージ可。改善は後続可 |
| REQUEST CHANGES | 修正後にマージ |
| BLOCK | 重大な問題がありマージ不可 |
| UNABLE TO DETERMINE | 証拠不足。不足資料を列挙 |

資料が足りない場合は yes/no に押し込まず `UNABLE TO DETERMINE` にする。末尾に「確認済み／未確認」を1行ずつ残す。実際の投稿・承認は別途依頼がある場合のみ。

## CI の見方

- required checks が揃って成功しているか（skipped / cancelled を見る）。
- 失敗は base ブランチでも起きるか、ローカルで再現するか。
- 「flaky」と言うなら根拠を示す（履歴・timing・共有状態・外部依存）。rerun が通っただけでは足りない。

## 再レビュー

前回から変わった差分だけを見ない。最初の問題は解消したか / workaround ではないか / 新しい問題を作っていないか / テストは本当に regression を捕まえるか / 不要な変更が増えていないか / API・behavior を意図せず変えていないか。

## 証拠のルール

- 主張には file:line、コマンド出力、再現手順のどれかを添える。
- 推測は「推測」と書く。未確認は未確認と書く。
- 既存の規約は原文を引用し、類似箇所と区別する。

## Gotchas

- CI が緑でも正しいとは限らない。赤でも今回の変更が原因とは限らない。
- PR 説明を信じない。差分と一致するか見る。
- 既存レビューや AI の指摘も無条件に正しくない。
- 一度決めたことを同じ根拠で蒸し返さない。
- テストがあることと、バグを検出できることは別。
- 修正案が新しい問題を生まないか確認する。
- 最新技術を導入すること自体を目的にしない。

## 図

構造が変わる差分は、変更前→変更後の流れを1経路の図で1枚添える。

## 例

「空入力の検索で何も返らない」差分。
- 確認: 仕様に空入力の期待が書かれていない。テストは0件。
- 指摘: Medium / Likely / Confidence: Medium「空入力の期待動作が未定義のまま分岐を追加している」。根拠: file:line。修正案: 仕様を決めるか、既存動作を維持。必要なテスト: 空入力・空白・null。
- 誤検知: `??` は正しい（`||` ではない）。
