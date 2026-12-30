# 実装タスク（Draft、全て未着手）

## 1. P0 基盤（他タスクの前提）
- [ ] 1.1 CU-01..11 の要件・現状調査・設計のレビュー、対象版とread-only方針を確定。
- [ ] 1.2 共通出力契約、Evidence/Step/Scenario/Coverage schemaの固定、既存common/skill-systemとの矛盾解消。1.1依存。
- [ ] 1.3 既存主担当のdescription・非対象/補助条件・モード・クライアント別ロード方針を調整。1.2依存。
- [ ] 1.4 referencesの配置・インストール後の解決確認、既存行数チェック、README/catalog/docs統計更新方針。1.2依存。

## 2. P0 説明機能（1.2,1.3依存）
- [ ] 2.1 CU-01/02 code-mapに現状・branch/PR比較・全変更一覧・変更前後図。
- [ ] 2.2 CU-03/06 learnに全行・式評価・関数/アロー/型・scope/closure/短絡/原理解説。
- [ ] 2.3 CU-04/05 code-mapにTB trace、周回/再帰/非同期、値/参照/型/状態、複数シナリオ、例とASCII/Mermaid fallback。
- [ ] 2.4 CU-07 debug/review/testに原因連鎖、潜在問題、仮説の反証、修正前後、再発防止。
- [ ] 2.5 CU-08 researchにversion resolver方針、公式根拠/互換判定、MDNと規格の使い分け。
- [ ] 2.6 CU-09/10 共通権限・secret/redaction・外部照会許可・未知/部分出力、再開と証拠無効化。2.1–2.5依存。

## 3. P1 決定論的補助（2依存、PoC承認後）
- [ ] 3.1 change_report.shの既定互換を保つbranch mode設計とfixture（clean/diverged/rename/binary/untracked/shallow/merge-base複数）。
- [ ] 3.2 Gitのraw/diff行対応、snapshot整合、untrustedパス/外部diff対策、statusとscope。
- [ ] 3.3 TS compiler checker任意アダプタ (版・依存許可/tsconfig、symbol/type、source range、未解決扱い)。
- [ ] 3.4 IR validator/render (ASCII, Markdown, Mermaid検証)、上限・coverage・チャンク・manifest。
- [ ] 3.5 セキュリティ・権限・性能fixture、タイムアウト・縮退・キャッシュ無効化。3.1–3.4依存。

## 4. P2 任意拡張（3依存、別承認）
- [ ] 4.1 Context7研修用公開queryで版指定/resolved版/公式原文/ログ・規約/料金に関するPoC。
- [ ] 4.2 BCDの固定データ版/flags/partial/range/removedのfixture、スキーマ移行。
- [ ] 4.3 既設LSP capability/position encodingとTree-sitter grammar、併用による精度/負荷の比較。
- [ ] 4.4 DifftasticやHTMLレンダラが理解時間を改善する場合のみ採用、CSP/escape/オフライン試験。
- [ ] 4.5 承認済み実測の隔離trace。観測・静的・手計算の照合と最小権限。

## 5. CU-11 評価・リリース（各phaseごと）
- [ ] 5.1 下記 eval計画から既存evals.json・架空fixtures・隔離採点データを追加、競合正負/near_miss見直し。
- [ ] 5.2 bash scripts/check_skills.sh, check_evals.sh, check_docs_stats.sh, test_install.sh、shell/whitespace、session analytics既存テスト。
- [ ] 5.3 OpenSpec CLI固定版で validate integrate-code-understanding --strict（未導入なら承認後実施）、変更の受入条件照合。
- [ ] 5.4 Claude Code/OpenCode/Codex別に実ロード証拠付きのA/B評価（有料/外部環境は許可後）。
- [ ] 5.5 結果に基づき採用/縮小/rollback、docs統計・changelog同期、独立レビュー、ユーザーの承認後のみ実装PRのマージ判断。
