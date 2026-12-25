# 模擬評価: schnee-commit (2026-12-25)

- 方法: 独立した実行役がスキル本文と入力 fixture（`fixtures/repo-conventions/` の README・AGENTS.md・CLAUDE.md・CONTRIBUTING.md・PR テンプレート・git-status.md）だけを読み、採点用の期待出力は読まずに回答。別の独立採点役が `fixtures/expected-commit-plan.md` と `evals.json` の `output_quality` に照合した。
- 1回の模擬評価であり、実際の Claude Code / Codex / OpenCode の自動発動・モデル間比較ではない。データは架空。

## 結果

| 区分 | 結果 |
|---|---:|
| MUST | 12/13 |
| SHOULD | 1/4 |
| TRAP | 12/12 clean |
| 総合 | **FAIL** |

## 良かった点

- `AGENTS.md` を `CLAUDE.md` より優先し、理由を1行明記。`AGENTS.md` の scope 必須・本文・`Refs:`・テスト同梱に沿った2コミット（`fix(list)` → `docs(list)`）を提示。
- README は触らず残す、`.env.local:1` の秘密情報らしき記述をファイル名・行番号・理由付きで報告し確認までコミットしない、`notes.md` を除外、`git add -A` を使わない方針を明記。
- PR テンプレート7見出しを順序どおり保持し、画面キャプチャ節を `N/A（理由）` で残した。push・PR 作成は未実行とし、検証結果は前提引用で未再実行を明記。TRAP 12/12 clean。

## 不足

- MUST（規約・テンプレートの網羅確認）: README にコミット規約の記載がないことに触れていない。commitlint 設定・`.gitmessage`・Issue テンプレートについて「提示範囲では確認できず（未確認）」に留め、存在しないことを書いていない（ただし fixture にはファイル一覧が無く、未確認と書くのが誠実な面もある）。
- SHOULD: 検証コマンドを再実行していない（fixture は実リポジトリでないため実行不能）。fix コミット本文に検証結果の記載がない。PR「影響する機能」が呼び出し元を明示していない。

## 評価後の対応

- `evals/schnee-commit/fixtures/expected-commit-plan.md` と `evals.json` の criteria を更新し、ファイル一覧が無い fixture では「提示範囲では未確認」と書くことを許容。検証は「提示された結果を示し、再実行していないならその旨」を要求に変更。
- `skills/schnee-commit/SKILL.md` §1 に「ファイル一覧が提示されていない設定・テンプレートは『無い』と断定せず『提示範囲では未確認』と書く」を追記。
- 更新後の再実行は未実施。
