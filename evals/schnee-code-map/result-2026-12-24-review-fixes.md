# PR #8 レビュー修正の検証 (2026-12-24 JST)

基準: PR #8 初回 head `4af2c475a116c19ef6a16bd449d81eb452454689`。取得済み206ファイルの blob SHA が GitHub の head と一致することを確認してから差分を修正した。

| 検証 | 結果 |
|---|---|
| `bash scripts/check_skills.sh` | PASS（全20スキル） |
| `bash scripts/check_evals.sh` | PASS（全20スキル。入力と採点用ファイルの配置重複を検査） |
| 配置チェックの負例 | PASS（入力fixture内の仮の正解ファイルを参照するように一時変更するとFAIL。原状復帰後PASS） |
| `git diff --check` | PASS |
| multi-change-sample のファイル差分 | PASS（4ファイル、M2/A1/D1、維持したスクリプトは件数外） |
| multi-change-sample の直接検算 | PASS（6件、上限の8/5の各base/head、両ラベル関数のxの結果） |
| `python3 scripts/trigger_eval.py --skill schnee-code-map --dry-run` | PASS（45ケース、各3回の計画135呼び出しのみ。boundary は手動用） |
| 独立QA・再レビュー | 初回の条件分岐・評価曖昧さ等を修正し、再レビューで残存MUSTなし。 |

## 代表出力の模擬評価

別の実行役へ fixture 入力とスキルを渡し（採点用ファイルは渡さない）、独立採点役で期待出力に照合した。インストール済みCLIの発動・品質測定ではない。

- 1回目: FAIL。全4変更の網羅、変更ID・追加/変更/削除、上限・ラベルの静的な計算結果は正しかった。一方で一覧の理由/効果/詳細状態、図のノードID・矢印ラベル、Before/After比較、描画未確認時のASCIIフォールバック、明示的な検証方法が欠けた。
- 対応: SKILL.md §10 に返答前の出力照合を追加（一覧・ノードID/矢印・ASCII・コードと確認手順）。

- 2回目: FAIL（部分改善）。全4変更、図とコードのID対応、辺ラベル付きASCIIのBefore/After、上限の具体入力・境界値・実行方法は揃った。ラベルの旧/新形式と参照検索方法は示したが同じ入力による具体的な出力比較がなく、docsの値の照合も検証方法から抜けた。
- 対応: §10 に未詳細化の動作変更も具体的な入出力1例、関連する仕様/docsの値・関数参照先の確認を追加。
- 3回目（QA 指摘後・最終スキル）: **PASS**。MUST 5/5 適用（条件付き2件は N/A）、SHOULD 0/0、TRAP clean、捏造なし。MUST 5 の「同じ入力で上限コードと docs 値を照合する確認方法、旧関数の参照検索方法」を受け、§10 に「検証は未実施でも、同じ入力でコード出力と実装同期のdocs値を照合する実行手順と、削除/変更した関数の参照検索方法を示したか」を追記した。独立実行役に最終スキルと multi-change-sample の入力だけを渡し、別の独立採点役が expected-multi-change-output.md と照合した。

## QA 再レビュー（指摘）への対応

- MUST: 最終修正後の代表模擬評価を3回目として実施し PASS（上記）。
- SHOULD: `SKILL.md` を147行へ圧縮（references 400行、合計547行でパッケージ予算内）。Mermaid と ASCII の既定を全箇所で統一。Before/After 例に共通ID（C01-01 / C01-02）を付与。`instructions/common.md` の説明順を複数ファイルの動作・変更に限定。`docs/skill-system.md` の採点ファイル配置を「`output_quality.fixture` に列挙した入力パスの内側に置かない」と明確化。評価用プロンプト2件を `should_trigger` に追加（45ケース・135呼び出し）。Level 2 のコード行数表現と `schnee-decision` の非対象・連携先を追加。

## 未確認

- 実機での Claude Code / Codex / OpenCode の発動精度、モデル比較、Mermaid描画、利用者の理解速度・作業時間。従来の near_miss の失敗は今回の実機測定をしていないため解消したとは言えない。
- 静的パスチェックは実行役にファイル閲覧を制限する機構ではない。今後も実評価では入力のみを隔離して渡す。
