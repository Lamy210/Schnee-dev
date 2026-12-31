## 何を

<!-- 変更の要約を箇条書きで。ファイル名・スキル名はリンクかコードで示す。 -->

## なぜ

<!-- 動機・背景・解いた問題。裏付けがあれば issue/コミット/計測値への参照を添える。 -->

## 検証

<!-- 実行したコマンドと結果。未実施はここに書かず「未確認」へ。 -->
- [ ] `bash scripts/check_skills.sh`
- [ ] `bash scripts/check_evals.sh`
- [ ] `bash scripts/check_docs_stats.sh`
- [ ] `bash scripts/test_install.sh`
- [ ] `bash -n scripts/*.sh`
- [ ] `node --test tools/session-analytics/test/*.test.ts`
- [ ] `node --test tools/code-understanding/test/*.test.ts`
- [ ] `python3 scripts/test_trigger_eval.py`
- [ ] `python3 scripts/test_check_docs_stats.py`
- [ ] `python3 scripts/test_check_evals.py`
- [ ] `python3 scripts/test_change_report.py`
- [ ] `git diff --check HEAD`

## 未確認

<!-- 未実施の検証・未確認の前提。無ければ「なし」と書く。 -->

## リスク

<!-- 影響範囲・互換性・戻しにくさ。無ければ「なし」と書く。 -->

## ロールバック

<!-- 戻す単位（コミット/ファイル/PR全体）と手順。 -->
