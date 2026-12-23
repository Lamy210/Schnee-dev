---
name: schnee-skill-creator
description: "Create skill: 新しいスキルの作成、既存スキルの改善、要件整理から SKILL.md・eval・静的検査まで。"
---

# スキル作成・改善の手順

スキル数を増やすこと自体を目的にしない。既存スキルとの重複を避け、必要なら統合を検討する。

## 1. 要件整理
- **目的** — 1スキル1目的。何をするスキルか 1 文で。
- **適用条件** — いつ発動するか（具体的な場面・キーワード）。
- **非適用条件** — どの場面では発動させないか。
- **既存スキルとの重複** — schnee-learn / review / finish / task / scope / reply / visual-spec / consistency / skill-eval との境界を明記。

## 2. 設計
- **入出力** — 入力として必要な情報、出力する形式。
- **手順** — 3〜7 ステップ。長い参考資料は `references/` に分離。
- **判断基準** — 条件と結論の対応を表で示す。
- **副作用** — 編集・外部送信・設定変更は明記し、必要なら確認フローを入れる。

## 3. 実装
- `skills/<name>/SKILL.md` を作成。frontmatter は `name`（ディレクトリ名と一致）と `description` 必須。
- スクリプトが必要な場合は `scripts/` に配置。
- テンプレートは `assets/`、参考資料は `references/`。
- **本体は原則100行以内**。

## 4. 評価
- `evals/<name>/evals.json` に発動すべき/すべきでないケースを各5件以上、境界条件3件以上。
- `scripts/check_skills.sh` を実行し静的検査を通す。

## 5. ドキュメント更新
- `docs/skill-catalog.md` にスキルを追加。
- README の使い分け表に反映（該当する場合）。

## 例
「コード理解のスキルが欲しい」→ schnee-learn が既に該当。learn の description を拡張し、eval にケース追加。新規作成はしない。
