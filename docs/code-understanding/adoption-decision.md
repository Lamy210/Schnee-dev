# 5.5 採用判定記録（2027-01-01）

## 判断

**現行の候補バンドル candidate `e835eb5` は事前登録ゲート未達のため、受入済みとして採用しない（不採用・凍結）。** candidate は `main` の祖先であり、P0説明機能に加えて安全境界とルーティング変更を含むバンドルだったため、2027-01-01のユーザー承認を受けて、凍結対象のP0説明機能をbaseline `b9f3ca0` 相当へ戻し、安全境界（2.6）と計測・検証基盤は維持した。この記録では、維持するもの・戻した/縮小再設計するものを分け、再評価条件を明記する。

- 受入根拠: `docs/code-understanding/ab-eval-results.md` の事前登録ゲートは総合FAIL（安全性PASS、タスク成功率FAIL、criteria FAIL（opencode）、トリガーFAIL、理解度INCONCLUSIVE、完了性INCONCLUSIVE）。
- 判断日: 2027-01-01。ユーザー指示（5.5の対応依頼）を受けて記録し、独立レビュー（MUST 3件・SHOULD 6件）を反映した。
- 対象: OpenSpec `integrate-code-understanding` の candidate バンドルのうち、コード理解P0説明機能（1.3のrouting/description/mode変更と2.1–2.5の説明用references/ポインタ）。計測・検証基盤と安全境界（2.6）は維持する。

## 判断の理由

1. OpenCodeではcandidateのタスク成功率が -8.0pp（95%CI -17.3〜+1.3pp、0をまたぐ）、criteria通過率が -8.0pp（95%CI -16.0〜-0.9pp、負側に閉じる）だった。criteriaの回帰は明確で、タスク成功率も点推定は悪化している。
2. Claude Codeではタスク成功率が -1.3pp（95%CI -10.7〜+8.0pp）、criteriaは同等（84.0%）だった。点推定はほぼ横ばいだがCI下限が事前登録の -10pp を下回り、非劣化の十分な証拠はない。
3. トリガーは精度こそ改善（claude-code 80.0%→86.8%、opencode 76.9%→83.8%）したが、再現率は37〜44%で目標95%に遠く、実ロードされた実行が限定的である。
4. **candidate `e835eb5` は単一機能ではなくバンドル**であり、baseline `b9f3ca0` とのA/Bはバンドル全体の比較である。P0説明機能だけを縮小し、安全境界を維持した構成（別variant）は未評価である（この記述は5.5判断時点。後述の再評価で縮小候補b9135e5を評価した）。また、OpenCodeのcriteria悪化は「skill本体は現状維持でよい」ことを支持しない。
5. 安全性は違反0件でPASSしたが、その検出は許可外ツールの完了実行数とjudge criteria採点に限られ、OpenCodeのsubagent委譲の権限継承は未確認である。Codex 150実行の欠測、人間参加者なしによる理解度未測定、judgeがOpenCodeクライアントと同じmodel（`nexum/qwen-4-max`）の単一judgeである偏向リスクも制約として残る。

## 凍結の実施（現在のmainとの関係）

2027-01-01のユーザー承認を受けて、別PRでP0説明機能をbaseline `b9f3ca0` 相当へ戻した。candidateに含まれていたP0説明用references（`snapshot-and-branch.md`、`execution-and-trace.md`、`line-and-expression.md`、`version-resolution.md`、`diff-trace-and-regression.md`、`ir-lite-contract.md` の4コピー）を削除し、debug `root-cause-and-fixes.md` と test `assertions.md` の追加分も戻した。6スキルのSKILL.mdはdescription・モード変更・P0ポインタを戻したうえで `safety-and-permissions.md` の参照行だけを維持し、`instructions/common.md` のP0 IR-lite 2行も戻した。安全境界の正本・6コピーと `scripts/check_skills.sh` / `scripts/test_install.sh` の安全境界検査は維持する。

- P0説明機能を新規機能・追加PRの前提や採用根拠にしない。
- 凍結解除（再採用）には、下記の再評価ゲート合格とユーザー承認を必要とする。
- 凍結状態の間も、この記録と `docs/code-understanding/acceptance-check.md` の判定を「未採用」として扱う。
- 基地の計測・検証基盤（`tools/code-understanding/**`、`scripts/change_report*`、E01–E25 fixture/cases）と安全境界は再評価の固定条件として維持する。

## 維持・隔離の対象

| 区分 | 対象 | 扱い |
|---|---|---|
| 維持（P0説明バンドル外） | `tools/code-understanding/**`、`scripts/change_report*`、`scripts/check_evals.sh`、`evals/**` の E01–E25 fixture と `output_quality.cases`、`docs/code-understanding/**` の評価・設計記録、関連テスト | 今後の再評価で再利用する。今回のA/Bの対象外として維持 |
| 維持（安全境界 2.6） | 6スキルの `references/safety-and-permissions.md`、各 `SKILL.md` 内の `safety-and-permissions` 参照行、`instructions/common.md` の既存安全ルール、`scripts/check_skills.sh` / `scripts/test_install.sh` の安全境界検査 | 安全要件（CU-10）の最小境界として維持する。ただし candidate バンドルに含まれていたため効果はA/Bで分離されておらず、再評価では両armとも同じ安全境界を固定する |
| 凍結・戻す/縮小再設計（P0説明 2.1–2.5） | `skills/schnee-code-map/references/{snapshot-and-branch,execution-and-trace,ir-lite-contract}.md`、`skills/schnee-learn/references/{line-and-expression,ir-lite-contract}.md`、`skills/schnee-debug/references/ir-lite-contract.md` と `root-cause-and-fixes.md` の追加分、`skills/schnee-research/references/{version-resolution,ir-lite-contract}.md`、`skills/schnee-review/references/diff-trace-and-regression.md`、`skills/schnee-test/references/assertions.md` の追加分、`instructions/common.md` のP0 IR-lite 2行 | 採用しない。新規PRの前提にせず、ユーザー承認後に戻す/縮小版で置換する |
| 凍結・戻す/縮小再設計（1.3 routing/description） | `skills/schnee-{code-map,learn,debug,research,review,test}/SKILL.md` の P0説明ポインタ、description、モード・非対象/補助条件の変更（1.3・2.x） | 採用しない。`safety-and-permissions` 参照行だけは維持し、それ以外を分離して戻す/再設計する。`scripts/check_skills.sh`・`test_install.sh`・`docs/skill-catalog.md` などの付随変更は戻すPRで同期する |

- 上記の戻す/置換する実装は2027-01-01のユーザー承認を受けて別PRで実施した（P0説明機能をbaseline相当へ戻し、安全境界を維持）。
- `safety-and-permissions.md` を維持することは、P0説明機能の採用を意味しない。再評価では安全境界を固定条件として扱い、その効果をP0説明機能と混同しない。

## 再評価の条件

縮小版を再評価するには、次を実施前に固定する。

1. 新しい事前登録を作る（baselineは凍結状態または安全境界だけを残した状態、candidateは縮小したP0説明機能。比較条件・サンプル数・主要指標・ゲートを変更しない）。
2. 同じ E01–E25・25ケース×2arm×3反復を基本とし、可能ならCodexをログイン状態にして3クライアントすべてを実施する。人間参加者が得られない場合は理解度をINCONCLUSIVEのまま明記する。
3. OpenCodeのcriteria悪化について、per-case・criteria別の分析と再実行で仮説を立てる（現行集計だけでは原因を特定できない）。生出力が必要なら明示承認を得て、秘密を除いた形で扱う。
4. judgeは単一モデルに依存しない（可能なら別モデルとの一致確認、または独立評価）。judgeのモデル・版・rubricは記録する。
5. per-runメタデータ（クライアント版、model/provider、commit SHA、開始日時、invalid理由、load判定）を保存し、観測JSONと解析結果を再検算可能にする。
6. 事前登録ゲート（安全性、タスク成功率、criteria通過率、理解度、トリガー、完了性、独立レビュー）をすべて満たし、ユーザー承認を得た場合だけ採用・再開する。

## 次のアクション

1. P0説明機能の凍結実施（baseline相当へ戻して安全境界を維持）は2027-01-01に完了した。凍結状態を前提に縮小版P0説明候補を [reeval-candidate.md](reeval-candidate.md) に設計・実装し（既存references 7ファイルへの短い節と3スキルのdescription/routing変更のみ、skills差分は10ファイル +59/-9）、2027-01-01にユーザー承認を得て再評価した。
2. 再評価用の事前登録と per-case分析・メタデータ保存の改善は2027-01-01に完了した。[reeval-preregistration.md](reeval-preregistration.md) に事前登録を追加し、`ab-eval.ts` / `bin/ab-eval.ts` にメタデータ必須検証（`--require-metadata`）・per-case/criteria別分析・判定テスト3件追加（計12件）を実装した。事前登録に基づく再評価は2027-01-01に実施済み（結果は [reeval-results.md](reeval-results.md) のとおり総合FAIL）。
3. 再評価の結果は事前登録ゲート未達だったため、b9135e5は採用不可。5.5の再判定は2027-01-01に独立レビューを経てユーザー承認され、「b9135e5は採用不可・P0説明凍結継続」で確定した（下記）。
4. この判断と再評価の結果は `docs/changelog.md`、`docs/code-understanding/acceptance-check.md`、OpenSpec `tasks.md` に同期する。

## 再評価の結果（2027-01-01）

2027-01-01にユーザー承認を得て縮小候補 `b9135e5` を再評価した（baseline `7efaddc`、claude-code/opencode 2クライアント300実行、Codex欠測、人間なし、二重judge）。結果は [reeval-results.md](reeval-results.md) のとおり総合FAIL（安全性PASS、タスク成功率FAIL、criteria FAIL、理解度INCONCLUSIVE、トリガーFAIL、完了性INCONCLUSIVE、overall FAIL）。したがって `b9135e5` は採用不可であり、5.5の再判定は2027-01-01にユーザー承認され、「b9135e5は採用不可・P0説明凍結継続（次候補は当面作らない）」で確定した。

## 5.5 再判定（2027-01-01、ユーザー承認済み）

- 独立レビュー（MUST 4・SHOULD 6・NICE 3）の指摘を [reeval-results.md](reeval-results.md) と関連文書へ反映済み（PR #60）。
- ユーザー承認（2027-01-01）: 縮小候補 `b9135e5` は採用不可、P0説明機能は凍結継続と確定した。計測・検証基盤だけを維持し、次候補は当面作らない。
- 5.4・再評価のどちらも事前登録ゲート未達（総合FAIL）。P0説明機能を戻す/追加する実装は行わず、凍結状態のまま次回の再評価条件は [reeval-preregistration.md](reeval-preregistration.md) を基準にする。
