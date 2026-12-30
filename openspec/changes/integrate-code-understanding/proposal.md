# 提案: コード理解・原因分析の統合

## Why
AIが作成したコードの全体像・ブランチ変更・個別行・内部評価・データ変化・原理・版固有の問題を、人が図と具体例で検証できるようにする。既存21スキルは経路/意味/原因/調査/レビューの責務を持つが、明示した詳細への段階開示やブランチ比較、共通証拠、版適合の接続が不足する。

## What Changes
- 既存code-map/learn/debug/researchを主担当とするモード、review/finish/test等の必要時補助。
- snapshot付きコードベース状況、branch/commit/working tree差分、全行と式評価、上→下の反復/シナリオ/データtrace。
- version-aware docs、根本原因仮説・潜在問題、修正前後・回帰検証。
- 共通中間表現・出力・権限・評価契約、段階的導入。P0はIR-liteのプロンプト運用、P1でschemaVersion=1の完全IRとvalidatorを追加する。任意解析器/外部providerはPoCと承認後、Context7は構造化allowlistクエリvalidator実装まで有効化しない。

## Capabilities
### New Capabilities
- `code-understanding`: 根拠付き統合コード理解・分析・可視化。

### Modified Capabilities
- なし（mainに既存OpenSpecのbaselineなし、既存スキルの本文改修は後続タスク）。

## Impact
skills、references、instructions、docs、evals、scripts、任意tools/code-understanding。既存インストール/発動/評価契約維持。新規依存・ツール設定・コード修正をこのDraft PRで行わない。詳細は docs/code-understanding/。
