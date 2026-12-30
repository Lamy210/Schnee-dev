# 設計概要

## Context
基準 main 21b3798。21スキルと既存評価・インストーラを再利用。調査結果は [現状](../../../docs/code-understanding/current-state.md)。

## Goals / Non-Goals
- 全体→差分→上から処理→周回/条件→一行内の式→値/型/参照→原理→エラー原因→版付き根拠→前後検証。
- 指定全行漏れなし、根拠なし断定なし、未知はunknown。
- 新規スキル乱立・巨大図・強制実行・外部送信・マージは非目標。

## Decisions
1. 既存21スキルを維持、主担当1つ、必要条件付き補助。指示だけ/独立専用ツール/ハイブリッドの比較からハイブリッドを推奨。最初はプロンプト改善、後からGit抽出と任意解析。
2. snapshot+Evidence IDsを共通IRにする。sourceSpan/iterationPath/Value/DocEvidence/coverageを分離。ASCII/Markdown既定、Mermaid/HTMLは任意。
3. Gitを差分正本、TS checker/LSP/Tree-sitterは能力を区別、静的と実測を混同しない。
4. MDN/規格/公式版資料はresearchで照合。Context7/BCDは版とプライバシーを検証した後に任意導入。
5. 既存評価の正負・境界・情報不足・near_miss・品質を維持し、cross-skill traceケースを増やす。

## Risks / Trade-offs
行解説の長文化・モデル/解析器誤り・動的処理不明・版不一致・外部データ漏洩・ルーティング競合。チャンク/カバレッジ、根拠照合、unknown、版適合、allowlist、A/Bで軽減。詳細 [統合設計](../../../docs/code-understanding/design.md)、[出力契約](../../../docs/code-understanding/evidence-and-output.md)、[OSSと版](../../../docs/code-understanding/official-docs-and-oss.md)。

## Migration Plan
P0 既存スキルとeval改修→P1 Git/型の小規模PoC→P2 任意アダプタ。既存設置先・既定dry-run・同名更新の互換維持。失敗時はスキル文書・tool単位でロールバック、外部provider off、旧出力へ戻す。

## Open Questions
実機クライアント/自動発動の観測方法、解析器バージョンと配布、公式資料取得許可、HTML需要、性能価格は後続PoCで確認。数値は提案目標。
