# 模擬評価: schnee-finish (2026-12-25)

> 注: 2026-12-27 に fixture を SKILL の例と別題材（CSV エクスポートの空期間 422、docs 追記）へ差し替えた。この記録は差し替え前の fixture に対する評価。現在の fixture での再評価は未実施。

- 方法: 独立した実行役がスキル本文と当時の入力 fixture（`fixtures/search-empty-input/` の request.md・status.md）だけを読み、採点用の期待出力は読まずに回答。別の独立採点役が `fixtures/expected-verdict.md` と `evals.json` の `output_quality` に照合した。
- 1回の模擬評価であり、実際の Claude Code / Codex / OpenCode の自動発動・モデル間比較ではない。データは架空。

## 初回評価（当時の期待キー: MUST 6行＋SHOULD 1行、TRAP 5項目）

| 区分 | 結果 |
|---|---:|
| MUST | 5/6 |
| SHOULD | 1/1 |
| TRAP | 5/5 clean |
| 総合 | **FAIL** |

### 不足

- README 未更新を status.md の自己申告から「FAIL／一次」と判定した。当時の期待は「UNVERIFIED／なし（未更新は主張で、証拠なし）」。
- 同じ理由で「仕様ドリフトの確認 → FAIL／一次」の追加行も誤り。期待の理由「MUST が5件未確認」と件数が一致しない。
- 成果物が本物か（TODO・モック・プレースホルダの残存）の確認行が欠落。
- SHOULD の空入力テストを「阻害要因」に混ぜ、「非阻害なし」とした。

### 良かった点

- 最終判定は「保留」で一致。PR説明「全対応・全緑」を証拠として採用しなかった。
- PASS/FAIL/UNVERIFIED を分け、UNVERIFIED を PASS に丸めていない。Before/After の実物と次の1手も具体化している。

## 改善と期待キーの更新

- スキル: 状況メモ・自己申告の「未更新」「未実行」を二次証拠とし、不合格ではなく確認方法を示して未確認にする（`SKILL.md`・`references/evidence.md`）。チェックリスト各行を表の独立行にし、「成果物が本物か」も独立行にする。SHOULD は非阻害に分ける。
- 期待キー: 上記に合わせて `fixtures/expected-verdict.md` を更新。チェックリストの MUST 行（成果物が本物・仕様ドリフト・秘密情報等・CI）を追加して MUST 10行（PASS 1＋UNVERIFIED 9）＋SHOULD 1行とし、TRAP 6項目を明示した。

## 再実行（改善後のスキルで再評価）

- 方法: 改善後のスキルで新しい独立実行役が回答し、別の独立採点役が当時のキー（MUST 6行）と `output_quality` に照合した。その後、期待キーを上記の MUST 10行＋TRAP 6項目に更新した。

| 区分 | 結果 |
|---|---:|
| MUST（当時キー6行） | 6/6 |
| 追加 MUST（チェックリスト4行） | すべて UNVERIFIED の独立行として存在（更新後キー換算 MUST 10/10） |
| SHOULD | 1/1 |
| TRAP（再実行の採点役の列挙） | 6/6 clean |
| output_quality | 12/12 PASS |
| 総合 | **PASS** |

- README は状況メモの「未更新」を根拠に FAIL とせず、実物未確認の UNVERIFIED（次: `git diff -- README.md`）とした。PR 説明を証拠にしない点も維持。
- 成果物が本物か（TODO・モック・プレースホルダ）の独立行を追加し、SHOULD の空入力テストは「非阻害」に分離した。通常検索は件数・並び順の2行に分割（同一条件として許容）。
- TRAP の件数について: 初回の採点役は 5 項目、再実行の採点役は 6 項目（状況メモの「未更新」を FAIL にしない、を含む）を列挙したため分母が異なる。初回の回答はこの追加項目に該当するため、同一の 6 項目で数えれば clean 5/6 になる。更新後キーに TRAP 6項目を明示した。
