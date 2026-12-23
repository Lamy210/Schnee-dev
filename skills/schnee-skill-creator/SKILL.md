---
name: schnee-skill-creator
description: "Create skill: 新しいスキルの作成、既存スキルの改善、descriptionの調整、eval・静的検査までを支援する。「スキルが発動しない」「誤発動する」「SKILL.mdを直したい」も対象。通常のコード実装や、スキルの評価だけ（schnee-skill-eval）なら使わない。"
---

# スキル作成・改善の手順

スキル数を増やすこと自体を目的にしない。既存スキルとの重複を避け、必要なら統合を検討する。

## 1. 要件整理
- **目的** — 1スキル1目的。何をするスキルか 1 文で。
- **適用条件** — いつ発動するか（具体的な場面・ユーザーの言い方）。
- **非適用条件** — どの場面では発動させないか。近いスキル名を挙げる。
- **既存スキルとの重複** — schnee-learn / review / finish / task / scope / reply / visual-spec / consistency / skill-eval との境界を明記。
- **材料** — 実際の作業で直したこと、固有の手順、ハマった点を集める。一般論だけから作らない。

## 2. 設計
- **description が発動の唯一の手がかり**。自然な依頼文、英語の技術用語、使わない場面を入れて 1024 文字以内。
- **入出力** — 入力として必要な情報、出力する形式。
- **手順** — 3〜7 ステップ。長い参考資料は `references/`、スクリプトは `scripts/`、雛形は `assets/` に分離。
- **判断基準** — 条件と結論の対応を表で示す。選択肢を並べず既定値を1つ決める。
- **副作用** — 編集・外部送信・設定変更は明記し、必要なら確認フローを入れる。
- **安全性** — 悪意ある内容や、説明から連想できない動作を入れない（Lack of Surprise）。
- **Gotchas** — 実際にハマった点だけを書く。一般論は書かない。

## 3. 実装
- `skills/<name>/SKILL.md` を作成。frontmatter は `name`（ディレクトリ名と一致）と `description`。
- **本文は100行を目安、上限は公式仕様の500行**。超えそうなら詳細を `references/` に分離し、本文は判断と参照だけ残す。エージェントが既に知っている一般知識は削り、固有の規約・罠・入出力形式だけ残す。
- 検証ループ: 編集 → `bash scripts/check_skills.sh` → `bash scripts/check_evals.sh` → 失敗を直す。

## 4. 評価（サブエージェントで分離）
- `evals/<name>/evals.json` に should_trigger 5+ / should_not_trigger 5+ / boundary 3+ / insufficient_info 2+ / near_miss 3+（expected_skill 付き）。
- **1ケース = 1サブエージェント**。前のケースの文脈を引き継がない新規実行で測る（Claude Code なら `context: fork` + `agent`）。
- スキルなし / 現行 / 改善後 を同じ入力で比較し、発動率と出力品質を分けて記録する。時間とトークン数も取れる場合は残す。
- トレース上で同じ補助スクリプトを毎回書いているなら、`scripts/` に1つ固めてスキルから使わせる。
- 詳細は schnee-skill-eval に従う。

## 5. ドキュメント更新
- `docs/skill-catalog.md` にスキルを追加。
- README の使い分け表に反映（該当する場合）。
- `docs/changelog.md` に「何を・なぜ変えたか・検証」を追記。

## 例
「コード理解のスキルが欲しい」→ schnee-learn が既に該当。learn の description を拡張し、eval にケース追加。新規作成はしない。
