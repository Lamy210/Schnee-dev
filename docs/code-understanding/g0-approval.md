# G0 設計レビュー承認記録（1.1、2027-01-01）

## 決定

2027-01-01 JST、ユーザー（Lamy210）は OpenCode の承認確認で「1.1 G0承認を記録する」を選択した。`integrate-code-understanding` の CU-01〜CU-11 の要件・現状調査・設計・対象版・read-only方針を G0 承認として記録する。

## 承認対象

- 設計: [design.md](design.md)、[evidence-and-output.md](evidence-and-output.md)、[eval-plan.md](eval-plan.md)、[official-docs-and-oss.md](official-docs-and-oss.md)、[current-state.md](current-state.md)、[fixture-allocation.md](fixture-allocation.md)、[ab-eval-plan.md](ab-eval-plan.md)
- P0共通出力契約（承認当時）: `skills/schnee-code-map/references/ir-lite-contract.md`（4主担当スキルへ同一コピー配布、`scripts/check_skills.sh` で検査。5.5凍結と2027-01-01の実施により削除済み、[adoption-decision.md](adoption-decision.md)参照）
- 安全境界: [skills/schnee-code-map/references/safety-and-permissions.md](../../skills/schnee-code-map/references/safety-and-permissions.md)（6スキルへ同一コピー配布）
- 受入条件の照合: [acceptance-check.md](acceptance-check.md)（5.3時点。G0承認によって実測・採用の未確認は解消しない）

## 承認した方針

- 既存21スキルを維持し、コード理解の主担当は `schnee-code-map` / `schnee-learn` / `schnee-debug` / `schnee-research` とする。1依頼1主スキル・補助は必要時のみ。
- P0はプロンプトとreferencesの改善、P1は `tools/code-understanding` の決定論的補助、P2は個別承認ごとの任意拡張とする。P0出力は `schemaVersion=1` を名乗らない。
- 既定は読み取り専用。対象コードの実行、外部送信、依存インストール、ファイル書込みは明示承認なしに行わない。
- 対象版の目安: Node 24系、OpenSpec CLI v1.6.0、TypeScript classic Compiler APIは任意（5.9.3/6.0.2で確認、7.1.2は非互換）、クライアントは Claude Code 2.1.357 / OpenCode v2.3.2 を実機確認済み、Codex CLIは未導入・公式記載のみ。
- 実測を要する項目（4.1の実送信、4.5の隔離実測trace、5.4の実ロードA/B評価）は、それぞれの実行前に別途の明示承認を得る。5.5の採用判定は5.1–5.4の結果、独立レビュー、ユーザー承認後にのみ行う。

## 未確認・変更しない事項

- G0承認はコード理解機能の「採用」や5.3のUNVERIFIED解消を意味しない。
- 実モデル・実クライアント・有料環境・人間参加者による評価は未実行のまま。各実行の許可と条件は別途記録する。
- 設計変更が必要になった場合は、変更内容・理由を `docs/changelog.md` と OpenSpec change に記録し、再承認の要否を判断する。
