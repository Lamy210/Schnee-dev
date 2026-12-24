# 説明改善の検証 (2026-12-24 JST)

対象: CodeMap の図・コード・短文・変更理由/効果・スクリプト説明の改修。基準 main: `1d393f1a80c821757001eeeb2b79b8a6cef06fd0`。

| 検証 | 結果 | 範囲 |
|---|---|---|
| `bash scripts/check_skills.sh` | 合格（PASS） | 全20スキル、README・references のリンク |
| `bash scripts/check_evals.sh` | 合格（PASS） | 全20スキルのeval構造 |
| `git diff --check` | 合格（PASS） | 今回の差分 |
| `python3 scripts/trigger_eval.py --skill schnee-code-map --dry-run` | 合格（PASS） | 初回コミット `4af2c47` 時点で42件・126呼び出し。現行 head は評価プロンプト追加で45件・135呼び出し（dry-runのみ、モデルは起動していない） |
| change-sample 実体の直接検証 | 合格（PASS） | Node で base/head のスクリプトを各3入力、6件の stdout・終了コードを照合 |
| 独立QA・再レビュー | 合格（PASS） | 初回の5件の MUST 指摘を修正し、再確認で残存 MUST なし |
| 代表 fixture の独立した実行役・採点役による模擬評価 | 合格（PASS） | change-sample 1件、期待出力の MUST 7/7。実行役は期待出力を読まず、ソースとスキルを読んで回答。実際のClaude Code/OpenCodeの発動ではない |

静的検査は GitHub の対象コミットから必要ファイルを取得したローカルスナップショット（取得した197ファイルのblob SHA一致を検証）で実行した。モデルの実機発動・Mermaid 描画は未実行（NOT RUN）。

## 架空スクリプトの検算

各スナップショットのディレクトリを cwd とし、`node scripts/check-items.mjs <JSON引数>` を実行した。npm コマンド経由の挙動や外部データは検証対象外。

| 入力 | base stdout / exit | head stdout / exit |
|---|---|---|
| `[]` | OK / 0 | EMPTY / 1 |
| `["x","y"]` | OK / 0 | OK / 0 |
| `["x",7]` | INVALID / 1 | INVALID / 1 |

模擬回答への QA で、JSON.parse は配列を保証せず、今回の入力が配列であることを区別するとより正確との指摘があった。説明規約にこの区別を明記した。

## 未確認

- 実際にインストールした Claude Code / Codex / OpenCode での自動発動、複数モデルでの回答品質・A/B比較、Mermaid 描画。
- 利用者の読み返し回数や理解速度、作業時間の改善は未測定。模擬1件の合格を発動率や利用者効果の実測としない。
