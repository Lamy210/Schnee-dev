# 実装タスク（Draft、実装は未着手）

進捗（2026-12-31）: OpenSpec CLI v1.6.0を導入し、`openspec validate integrate-code-understanding --strict` が1件PASS（exit 0）を確認済み。5.3は前提5.1が未完了のため未チェックのまま。1.5完了（正規化完全一致NG・3-gram高類似警告、`scripts/test_check_evals.py` 6件）。1.2・1.4はP0共通出力契約の正本referenceと4スキル同一コピー、配布検査、docs統計同期まで実装済み（G0承認の記録は1.1で扱う）。1.3は4スキルのdescription・非対象/補助条件・モード・クライアント別ロード方針を更新済み（各SKILL.mdは150行以内）。1.6は `docs/code-understanding/fixture-allocation.md` に128ファイルの再利用/不足マップとE01–E25の割当を確定済み（新規fixture本体は5.1で作成）。2.1–2.6はP0説明機能の各referenceとスキルポインタを実装済み（2.6の安全境界は6スキル配布コピーを `check_skills.sh` で検査）。3.1は `change_report.sh` のbranch mode（merge-base..head、NUL安全、終了コード0/2/3/4）を実装済み。3.2はraw/numstatとpatch hunkの行数照合、snapshot前後の再解決、外部diff/textconv無効化、status/scope出力を実装済み（`scripts/test_change_report.py` 11件、G0承認記録は1.1で別途）。3.3はTypeScript classic Compiler API任意アダプタを実装済み（依存明示許可・classic API必須・tsconfig/root allowlist・シンボル/型/source span・未解決/診断・部分結果、`tools/code-understanding/test/ts-checker-adapter.test.ts` 7件、実TS 5.9.3/6.0.2で任意確認）。3.4はIR validator/render（P0/P1、schemaVersion=1付与条件、ASCII/Markdown/Mermaid、chunk・maxBytes・coverage・manifest、JSON Schema）を実装済み（`tools/code-understanding/test/ir-validator.test.ts` 13件）。3.5はセキュリティ・権限・性能fixture、timeout・縮退・永続キャッシュなしを実装済み（`tools/code-understanding/test/security-and-performance.test.ts` 5件）。次は4.x P2と5.1以降（4.1/4.5は明示承認、5.4は有料/外部環境の許可後）。4.1はローカルvalidator/schema/CLI/モック送信0件テスト（6件）まで実装済みで、実送信PoCは明示承認待ち。4.2はBCD互換モジュール・v2 JSON Schema・架空fixture v1/v2・CLI・テスト6件を実装済み（実BCDデータ照合は未実施）。4.3はposition encoding変換・LSP capability/positionEncoding正規化・Tree-sitter grammar検証とCST byte位置正規化・3モード比較ハーネス・fixture・CLI・テスト8件を実装済み（全45件 pass。ABI 13–15、root絶対パス・NUL/制御文字・別ファイルURI拒否、重複claim排除、LSP partialのcombined伝播、unavailableはmetrics/tradeoff null。fixtureレベルの完了であり、実LSPサーバー・ネイティブTree-sitter runtimeでの実測比較は未実行・別途承認後、負荷はfixture宣言値）。次は4.4、4.5（明示承認）、5.1以降。

## 実行方針（並列化）
- G0 = 1.1の設計レビュー承認。G0前でも契約・調査の下書き（1.2、1.6、3.1の契約）は並行して進めてよい。
- G0後は 1.2 / 1.3 / 1.4 / 1.5 を並行し、P0実装 2.1–2.6 は 1.2–1.4 完了後にスキル別で並行する。
- P1は 1.2 完了後に 3.1–3.4 を並行し、3.5で統合する。P2は3.4と個別承認後。評価 5.x は各レーンと並行し、5.5を最終ゲートにする。
- 前提が未完了でもinterfaceが固定済みなら下書きを進めてよい。各タスクの「前提」に明示する。

## 1. P0 基盤
- [ ] 1.1 CU-01..11 の要件・現状調査・設計のレビュー、対象版とread-only方針を確定する（G0承認）。
- [x] 1.2 共通出力契約とP0 IR-lite項目（Snapshot/Evidence/Claim/Coverage/Step-lite/Scenario-lite/DocEvidence-lite）を確定する。P0ではJSON Schema・validator・`schemaVersion=1`を要求せず、P1完全IRはP1実装で固定する。common/skill-systemとの矛盾を解消する。前提: 1.1と並行下書き、G0で承認。（2026-12-31: 正本 `skills/schnee-code-map/references/ir-lite-contract.md` と `instructions/common.md` / `docs/skill-system.md` の整合を更新。G0承認の記録は1.1で別途扱う）
- [x] 1.3 既存主担当（code-map/learn/debug/research）のdescription・非対象/補助条件・モード・クライアント別ロード方針を調整する。SKILL.mdは150行以内（WARN回避）を維持し、詳細はreferencesへ置く。前提: 1.2の用語案。（2026-12-31: 4スキルとも149–150行を維持。descriptionと非対象/補助条件を更新し、`docs/code-understanding/design.md` にモードとクライアント別ロード方針を追加。`docs/skill-catalog.md` の互換性も更新）
- [x] 1.4 referencesの配置・インストール後の解決確認、150行/500行検査とdocs統計更新方針、共通出力参照の配布時コピー/ハッシュ方針を決める。前提: 1.2と並行可、確定後1.3へ反映。（2026-12-31: 正本をcode-map、同一コピーをlearn/debug/researchへ配置。`check_skills.sh` の同一性検査、`test_install.sh` の配置確認、`docs/skill-evaluation.md` の統計同期を追加）
- [x] 1.5 `scripts/check_evals.sh` に `should_trigger` / `near_miss` の正規化完全一致と文字3-gram高類似警告を追加し、既存ケースと候補の重複監査を自動化する。前提: 1.2の用語案と並行可。
- [x] 1.6 既存fixture（128ファイル）の再利用/不足マップとE01–E25のfixture割当を確定する。新規fixtureは入力と期待出力を分離する。前提: なし（1.1と並行）。（2026-12-31: `docs/code-understanding/fixture-allocation.md` に再利用/不足マップとE01–E25の入力・期待出力パスを確定。`eval-cases.draft.json` に fixtureAllocation を追加。新規fixture本体は5.1で作成）

## 2. P0 説明機能（1.2・1.3・1.4完了後、2.1–2.6を並列）
- [x] 2.1 CU-01/02 code-mapに現状・branch/PR比較・全変更一覧・変更前後図を追加する。（2026-12-31: `references/snapshot-and-branch.md` と SKILL.md の参照ポインタを追加）
- [x] 2.2 CU-03/06 learnに全行・式評価・関数/アロー/型・scope/closure/短絡/原理解説を追加する。（2026-12-31: `references/line-and-expression.md` と SKILL.md の参照ポインタを追加）
- [x] 2.3 CU-04/05 code-mapにTB trace、周回/再帰/非同期、値/参照/型/状態、複数シナリオ、例とASCII/Mermaid fallbackを追加する。（2026-12-31: `references/execution-and-trace.md` と SKILL.md の参照ポインタを追加）
- [x] 2.4 CU-07 debug/review/testに原因連鎖、潜在問題、仮説の反証、修正前後、再発防止を追加する。（2026-12-31: debug `root-cause-and-fixes.md`、review `diff-trace-and-regression.md`、test `assertions.md` を拡充）
- [x] 2.5 CU-08 researchにversion resolver方針、公式根拠/互換判定、MDNと規格の使い分けを追加する。（2026-12-31: `references/version-resolution.md` と SKILL.md の参照ポインタを追加）
- [x] 2.6 CU-09/10 共通権限・secret/redaction・外部照会許可・構造化クエリ・未知/部分出力、再開と証拠無効化を整備する。前提: 1.2完了。2.1–2.5と並行可。（2026-12-31: `safety-and-permissions.md` を正本として6スキルへ配布し、SKILL.md から参照。`check_skills.sh` / `test_install.sh` で同一性と配置を検査）

## 3. P1 決定論的補助（1.2完了とPoC承認後、3.1–3.4を並列）
- [x] 3.1 `change_report.sh`の既定互換を保つbranch modeをdesign.mdのCLI契約（`--mode branch --base <ref> [--head <ref>]`、終了コード0/2/3/4、NUL安全）通りに実装し、fixture（clean/diverged/rename/binary/untracked/shallow/merge-base複数）を追加する。前提: G0承認。（2026-12-31: `scripts/change_report.sh` と `scripts/change_report_branch.py` で実装。`scripts/test_change_report.py` 9件でclean/diverged/rename/binary/mode-only/特殊パス/untracked/shallow/merge-base複数/外部diff対策/引数・refエラーを検証。G0承認記録は1.1で別途）
- [x] 3.2 Gitのraw/diff行対応、snapshot整合、untrustedパス/外部diff対策、statusとscopeを整備する。前提: 3.1のCLI契約（実装完了は待たない）。（2026-12-31: `scripts/change_report_branch.py` でraw/numstatと `--unified=0` hunkの旧新行数照合、実行前後のref/merge-base再解決、`--no-ext-diff --no-textconv` と `--literal-pathspecs`、NUL/JSONパス、`status=complete|partial` と `scope=merge-base..head` を出力。`scripts/test_change_report.py` 11件で検証）
- [x] 3.3 TS compiler checker任意アダプタ（版・依存許可/tsconfig、symbol/type、source range、未解決扱い）。前提: 1.2完了。（2026-12-31: `tools/code-understanding/src/ts-checker-adapter.ts` / `bin/ts-checker.ts` を実装。`--allow-dependency typescript` 必須、classic Compiler API必須、tsconfig/root allowlist、0-based半開区間source span、未解決/型不明/診断/部分結果をJSON化。CIはfake moduleで7件、実TS 5.9.3/6.0.2は `SCHNEE_TEST_TS_MODULE` 指定で任意確認、TS 7.1.2は非互換）
- [x] 3.4 IR validator/render（ASCII、Markdown、Mermaid検証）、上限・coverage・チャンク・manifest。P0 IR-liteをP1完全IRの部分集合として受入れ、`schemaVersion=1`はvalidator通過出力だけに付与する。前提: 1.2完了。（2026-12-31: `tools/code-understanding/src/ir-validator.ts` / `src/ir-render.ts` / `schema/ir-v1.schema.json` / `bin/ir.ts` を実装。P0/P1 profile、必須項目・参照・coverage・sourceSpan・上限（maxBytes/maxSteps/maxDepth）、ASCII/Markdown/Mermaid・検証・フォールバック、chunk・maxBytes切り詰め・manifestを実装。`tools/code-understanding/test/ir-validator.test.ts` 13件）
- [x] 3.5 セキュリティ・権限・性能fixture、タイムアウト・縮退・キャッシュ無効化。前提: 3.1–3.4完了。（2026-12-31: `tools/code-understanding/test/security-and-performance.test.ts` 5件を追加。path traversal/絶対パス/symlink逸脱/tsconfig symlink拒否とroot外fileNames除外、Markdown HTML・リンク/画像エスケープ・Mermaidラベル検証、検証と描画全体の `timeoutMs` による `limit-timeout` とts-checker partial/timeout縮退、500 Step性能・maxSteps/maxBytes/maxDepth・chunk・切り詰め残りID、永続キャッシュなしの再検証を検証。CLIに `--timeout-ms` を追加しREADME/docsを更新）

## 4. P2 任意拡張（3.4と個別承認後）
- [ ] 4.1 Context7研修用公開queryで版指定/resolved版/公式原文/ログ・規約/料金に関するPoC。構造化`ExternalDocQuery` validator（公開allowlist、自由文・秘密・内部パス拒否、拒否時に送信0件をモックで確認）を必須とし、実送信は明示承認後だけ行う。（2026-12-31: ローカルExternalDocQuery validator、JSON Schema、CLI validate/build、送信ログ最小化、モックHTTPサーバーで拒否・未承認時送信0件のテスト6件を実装済み。実送信E2Eは明示承認待ちのため未完了）
- [x] 4.2 BCDの固定データ版/flags/partial/range/removedのfixture、スキーマ移行。（2026-12-31: `tools/code-understanding/src/bcd-compat.ts`、`schema/bcd-dataset-v2.schema.json`、`fixtures/bcd/dataset-v1.json` / `dataset-v2.json`、`bin/bcd-compat.ts`、`test/bcd-compat.test.ts` 6件を実装。数値版比較、v1/v2移行、flags/partial/range/removed/derived、優先順位、`correctness: "not-evaluated"` を検証。実BCDデータ・実レンダラとの照合は未確認）
- [x] 4.3 既設LSP capability/position encodingとTree-sitter grammar、併用による精度/負荷の比較。（2026-12-31: `tools/code-understanding/src/position-encoding.ts` / `src/lsp-adapter.ts` / `src/tree-sitter-adapter.ts` / `src/parser-benchmark.ts`、`fixtures/parsers/benchmark.json`、`bin/parser-compat.ts` を実装。LSP capability/positionEncoding正規化とUTF-8/16/32変換、Tree-sitter grammar ABI 13–15/版/拡張子検証、CST byte位置・ERROR/MISSING部分結果、LSP/Tree-sitter/combinedの精度・宣言負荷比較を実装し、`test/parser-compat.test.ts` 8件で検証。レビュー対応としてroot絶対パス・NUL/制御文字・別ファイルURI拒否、重複claim排除、LSP partialのcombined伝播、unavailableは`evaluated: false`・metrics/tradeoff null、CLI `--help`と不正入力検証を追加。fixtureレベルの完了であり、実LSPサーバー・ネイティブruntimeでの実測比較は未実行・別途承認後、負荷はfixture宣言値）
- [ ] 4.4 DifftasticやHTMLレンダラが理解時間を改善する場合のみ採用、CSP/escape/オフライン試験。
- [ ] 4.5 承認済み実測の隔離trace。観測・静的・手計算の照合と最小権限。前提: 3.5完了と明示承認。

## 5. CU-11 評価・リリース（各phaseごと）
- [ ] 5.1 下記eval計画から既存evals.json・架空fixtures・隔離採点データを追加、競合正負/near_miss見直し。1.6の割当に従い、既存fixtureは再利用する。前提: 1.5・1.6。
- [ ] 5.2 各変更PRで `bash scripts/check_skills.sh`、`check_evals.sh`、`check_docs_stats.sh`、`test_install.sh`、shell/whitespace、session analytics既存テストを実行する。
- [ ] 5.3 OpenSpec CLI固定版（v1.6.0）で `openspec validate integrate-code-understanding --strict` を実行し、変更の受入条件照合を行う。2026-12-31時点のDraftはCLI導入後に1件PASS（exit 0）を確認済み。受入条件照合と5.1完了後の再実行は未実施。前提: 5.1。
- [ ] 5.4 Claude Code/OpenCode/Codex別に実ロード証拠付きのA/B評価（有料/外部環境は許可後）。サンプル数・主要指標・解析方法を事前登録し、理解時間は非劣化を必須、20%削減は探索的仮目標として少標本で採否を決めない。前提: P0実装、大規模評価はP1以降。
- [ ] 5.5 結果に基づき採用/縮小/rollback、docs統計・changelog同期、独立レビュー、ユーザーの承認後のみ実装PRのマージ判断。前提: 5.1–5.4。
