---
name: schnee-skill-eval
description: "Evaluate skill: スキルの有効性評価、発動精度・誤発動の測定、A/B比較、evalケースの設計に使う。should-trigger/should-not-triggerのプロンプトを用意し、サブエージェントで分離実行して発動率と出力品質を測る。スキル本体の新規作成・大幅な改稿が主目的なら schnee-skill-creator を使う。"
---

# スキル評価の手順

発動することと、期待通りに動くことは別。**発動評価**と**出力品質**を分けて測る。

## 1. 発動評価（description）
- `evals/<name>/evals.json` に should_trigger 8〜10 / should_not_trigger 8〜10 / boundary 3+ / insufficient_info 2+ を用意する。should_not_trigger はキーワードが近い**ニアミス**を優先する。
- 1ケース = 1サブエージェント。文脈を持たない新規実行で、スキルが読み込まれたかを見る（Claude Code なら `context: fork` + `agent`）。
- モデルは非決定的なので **各ケース3回**実行し、発動率 > 0.5 で合否。
- ケースを train 60% / validation 40% に固定分割する。改善は train の失敗だけを見て行い、validation で汎化を確認する。
- 指標: Trigger Precision / Trigger Recall / 誤発動率 / ケース別発動率。
- 実測: `python3 scripts/trigger_eval.py --skill <name>`（claude CLI と、配置済みのスキルが必要）。
- 全スキルを毎回回さない。変更したスキルだけ、まず `--sample 5 --runs 1` で絞り、失敗ケースだけ3回に増やす。

## 2. 出力品質の比較
- **A. スキルなし** / **B. 現行** / **C. 改善後** を同じ入力で比較する。
- 必要なら A/B の順序を伏せた盲検で行う。
- 指標: タスク成功率、事実誤認、不要な追加提案、回答の長さ・トークン数、所要時間。
- 評価対象の回答例をテスト入力に漏らさない。
- サブエージェントの完了通知から、所要時間とトークン数を `timing.json` などにすぐ記録する（後からは取れない）。

## 3. 結果の保存
- `evals/<name>/result-YYYY-MM-DD.md` に記録。入力・出力・判定理由・実行回数・使用モデル・未確認を再現可能な形で残す。
- 実測できない項目は `unknown` とする。同じ内容の水増しケースは禁止。

## 例
schnee-review の評価:
- 発動すべき: 「このPRマージして大丈夫？」「LGTMでいい？」
- 発動しない: 「filterの意味が分からない」（→ learn）
- 境界: 「AIが問題ないって言ってるけどLGTMでいい？」
