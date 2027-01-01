# 再評価候補: 縮小P0説明（2027-01-01、評価実施済み）

 **2027-01-01にユーザー承認下で再評価を実施し、総合ゲート未達（FAIL）だった。結果と制約は [reeval-results.md](reeval-results.md) を参照し、5.5の再判定は独立レビューを経て2027-01-01にユーザー承認され、b9135e5は採用不可・P0説明機能の凍結継続（次候補は当面作らない）で確定した。**

## 候補の境界

- baseline: `7efaddc`（P0説明機能の凍結実施後。PR #56のハーネス変更はskills/instructionsを含まない）
- candidate: `b9135e5`（PR #57のsquash merge commit）。実装内容は本PRの差分で、[reeval-preregistration.md](reeval-preregistration.md) の candidate 行へ記録済み
- 対象は skills のうち code-map / learn / debug / research / review / test の6スキルだけ。新規referenceファイルは追加しない
- `instructions/common.md`、安全境界（`references/safety-and-permissions.md` と各SKILL.mdの参照行）、評価fixture・evalケース、`tools/code-understanding/**`、scriptsは変更しない
- 5.4より前のP0説明references（`ir-lite-contract.md`、`snapshot-and-branch.md`、`execution-and-trace.md`、`line-and-expression.md`、`version-resolution.md`、`diff-trace-and-regression.md`）は再導入しない

## 前回バンドルからの縮小点

前回 candidate `e835eb5` は24ファイル・+913/-20行のバンドルで、複数スキルへの共通IR契約コピー、大きな専用references、全スキルdescription/routing変更を含んでいた。5.4ではOpenCodeのcriteria通過率が-8.0ppとなり、原因をper-caseで分離できなかった。

今回の候補は次の方針で縮小する。

1. **グローバル変更をしない**: `instructions/common.md` のIR-lite規則を削除済みのままにする。ハーネスが読み込むのはskillsだけでもある。
2. **新規ファイルを増やさない**: 既存のreferences 7ファイル末尾に短い節を足すだけにし、発見・読込コストを抑える。
3. **説明の核だけを足す**: 5.4のE01–E25で不足が確認された観点（比較モード・変更一覧・反復/非同期trace、全行/式評価/参照/非同期、版の4区別と適用判定、変更前後traceと再発防止など）を、既存の流れを壊さず最小行数で補う。
4. **routingは3スキルだけ**: descriptionは code-map / learn / research の3スキルのみ、自然な依頼語（現状把握・branch差分・全行・式評価・版解決・公式資料の適合判定）を足す。debug / review / test のdescriptionは変更しない。
5. **安全境界を分離する**: 安全境界はbaselineに含まれる固定条件とし、候補の効果として数えない。P0説明機能だけの差分として評価する。

## 実際の差分

| ファイル | 変更 |
|---|---|
| `skills/schnee-code-map/SKILL.md` | descriptionと対象行に現状把握・branch/PR差分・全変更一覧・実行traceを追加。非対象を「主目的なら使わない（根拠が必要なら補助可）」に調整。§7の参照文末に比較モードとtraceの参照先を追記（150行維持） |
| `skills/schnee-code-map/references/output-templates.md` | §6「比較モードと変更一覧の扱い」を追記（比較モード、rename/binary/mode-only、shallow、untracked、予算内の全一覧と残りID、partial coverage） |
| `skills/schnee-code-map/references/path-verification.md` | §7「反復・再帰・非同期・状態のtrace」を追記（周回/break/continue、frame、Promise.all/最初のreject、expiresAt境界、pending IDs） |
| `skills/schnee-learn/SKILL.md` | descriptionと対象行に全行・式評価・参照・クロージャ・非同期の原理を追加。非対象を主目的の場合に調整。§11から§9を参照（150行維持） |
| `skills/schnee-learn/references/explanation-patterns.md` | §9「全行・式評価・参照・非同期の手順」を追記（行分類、評価順、短絡、filter後index、shallow copy、this、async） |
| `skills/schnee-debug/references/root-cause-and-fixes.md` | §6「最初の逸脱と再発防止」を追記（最初の逸脱Step、潜在問題、反証、修正前後の同一入力、再発防止） |
| `skills/schnee-research/SKILL.md` | descriptionと対象行に版解決（宣言・ロック・実行環境）・公式資料の適合判定を追加。非対象を主目的の場合に調整。§9から§9を参照（150行維持） |
| `skills/schnee-research/references/sources-and-evidence.md` | §9「版の4区別と適用判定」を追記（宣言/解決/実行/資料版、exact/applicable-range/incompatible/ambiguous/unavailable、数値版比較、BCD flags/partial/removed、unknown） |
| `skills/schnee-review/references/review-protocol.md` | §35「変更前後traceと再発防止」を追記（前後trace、UNABLE TO DETERMINE、仮説と反証、最小修正と回帰テスト） |
| `skills/schnee-test/references/assertions.md` | §8「修正前後の回帰と再発防止」を追記（修正前落ち/修正後通る、未実行の扱い、再発防止のassert） |

## 事前に確認したこと

- 6スキルのSKILL.mdは150行以内を維持（`scripts/check_skills.sh` の既存WARNは schnee-finish 152行のみ）。
- `scripts/check_docs_stats.sh` の実測: description合計 5,589文字、本文 3,111行、references 5,346行、最大パッケージ schnee-review 629行（本文/他はbaselineと同じ）。
- 新規referenceファイル・instructions/common.md変更・安全境界ファイル変更はない。
- 候補の説明節は既存の出力形式を置き換えず、既存referencesの末尾に追加するだけにしている。

## 再評価の制約と次アクション

- 実評価は2027-01-01に実施済みで、結果は [reeval-results.md](reeval-results.md)（2クライアント300実行・invalid 0・Codex 150欠測・二重judge・総合FAIL）。この文書は採用判断ではない。実施条件・判定・資料保存は [reeval-preregistration.md](reeval-preregistration.md) と [reeval-results.md](reeval-results.md) に従う。
- human参加者なしなら理解度はINCONCLUSIVEのまま、Codexがログイン可能なら3クライアント、不可なら `unavailableClients` に記録して150実行欠測とする。
- 次: 5.5再判定は2027-01-01に独立レビューを経てユーザー承認され、b9135e5は採用不可・P0説明機能の凍結継続（次候補は当面作らない）で確定した。将来再評価を続ける場合は新しい事前登録とユーザー承認が必要。
