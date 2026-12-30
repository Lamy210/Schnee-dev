# 共通出力仕様・解析契約（提案）

## 1. Snapshotと根拠
snapshotId = repo識別子（外部送信不可）+ resolved SHA群 + worktree/indexの内容digest + 対象設定/detector版。時刻・scope・取得元・対象ファイル一覧を付与。Gitでは base/head/merge-base の確定 SHA、ローカル/remoteの区別と最終取得時刻。ファイルは path/ref/side/startLine/endLine/startColumn/endColumn と hash。内部は0-based半開区間、UIは1-based、Unicode/LSP positionEncoding・UTF-8 byte offset変換をテスト。削除行はold、追加行はnew。薄いclone、detached HEAD、複数merge-base、未追跡、submodule、バイナリは明示状態。

| 比較モード | 意味/コマンド例（実装時） |
|---|---|
| branch | merge-base(base,head)→head; git diff base...head（merge-baseが一意の時） |
| endpoint | git diff base head（両端の状態差） |
| index | git diff --cached HEAD |
| unstaged | git diff（index→作業ツリーのtracked） |
| worktree | git diff HEAD（tracked）＋untracked別一覧 |
| range | git log base..head（コミット集合、diffとは別） |
| ahead/behind | git rev-list --left-right --count base...head |
| PR | プロバイダのbase/headをSHAで固定。PR表示差分とendpointを混同しない |

Gitの raw/name-status/numstat の NUL 区切りで改名・空白・改行パスを安全に処理。patch hunkのold/new行計数を照合。untracked・generated・binary・mode-only・rename-onlyは別の説明状態。対象コード全行は空行/括弧/コメントも「構造/コメント/空行」と分類、実行されたと誤認しない。差分では追加・削除を全件カウント、対応する置換ペアは推定と明記。欠落や出力制限は covered/total・残りIDで示す。行番号は実際に読めた根拠に限定。

## 2. 中間表現（実装時schemaVersion=1を定義）
| レコード | 必須フィールド（型・nullableを実装時固定） |
|---|---|
| Snapshot | id, baseRef/headRef, SHA, mergeBase[], comparisonMode, capturedAt, completeness, fileHashes, environmentId |
| Evidence | id, kind(static/observed/manual/hypothesis/unknown), locator, snapshotId, confidence, limitation, verification |
| Change | id, status(add/delete/modify/rename/copy/mode/binary), oldPath/newPath, oldSpan/newSpan, exactLines, reasonEvidenceIds, impactIds |
| CodeUnit | id, span, exactText, kind, symbolId?, parentId, inferredType?, declaredType?, evidenceIds |
| Edge | from,to, relation(call/import/read/write/return/event/await/type), evidenceIds, resolution(confirmed/candidate/unknown) |
| Scenario | id, title, input, initialState, assumptions, oracle?, branchRef, environmentId |
| Step | id, scenarioId, predecessorIds, index, iterationPath[], frameId, sourceSpan, expressionSpan?, operation, before/after, input/output, condition/result, effects, outcome, evidenceIds |
| Value | logicalId, type(declared/inferred/runtimeを区別), preview(redacted), origin, refId?, mutation, truncated |
| Claim | id, assertion, scope, evidenceIds, applicability, status(confirmed/inferred/hypothesis/unknown) |
| Coverage | requestedUnits, coveredUnits, excludedUnits with reason, pendingIds, complete |
| Issue | id, symptom, firstDivergenceStep, directCause, rootCauseHypotheses[], contributors[], trigger, impact, severity, confidence, regressionTestIds |
| DocEvidence | id, provider, officialUrl, title, section, product, requestedVersion, actualDocVersion, matching, retrievedAt, sourceRevision?, applicability, claimIds |

静的=読んだ/解析した根拠、手計算=仮データの予測、観測=同一snapshot/env/inputの実測。各Stepの値や順序に分類を付与。論理参照IDは説明用でありメモリアドレスではない。実測がなければ動的値はunknownまたは仮定。分岐やasyncは predecessorIds で因果順を表し並行の総順序を捏造しない。snapshot更新時は旧Evidenceをinvalidate。データの赤字伏字は構造を残す、秘密の復元不可。

## 3. 読み順と表示モード
概要→対象を示す図→実コード→処理図→行/式→データ→原理→別条件→問題/根拠→次の確認。通常は概要+必要な1経路、15–30行を目安。明示「全行」「全差分」「一周ずつ」は短さの制限より網羅優先。チャンクをファイル/関数/反復で分割、同一IDで再開。既定で正常1例・境界1例、複数依頼は通常/異常/境界に必要な追加ケースを選ぶ。比較時は入力・初期状態・外部応答・バージョンを揃え、意図的な差を明記。
| 要求 | 必須出力 |
|---|---|
| 現状 | モジュール3–7個の概要、入口/設定/依存、仕様→実装→テスト→観測の対応表、実装状態と検証状態を別軸 |
| branch | 比較basis、全ファイル、変更/影響の地図、前後の同条件trace、テスト・意味変更不明 |
| line | 元コード、old/new行番号、1行1解説、目的/入力/出力/副作用、必要な式分解と原理 |
| trace | 上→下、sourceSpan、変数前後、条件・戻り値・副作用、周回とスコープ |
| error | 初回異常点、期待/実値、原因連鎖、仮説/証拠/反証、修正前後、回帰 |
| principle | 言語・標準組込み・ランタイム・ライブラリ・規約の別、図と原理と実コード、対象版/根拠 |

## 4. 視覚表現の既定
方向TB。1枚1経路、7ノード超は分割し共通ステップID。正常は緑、エラーは赤、変更黄、維持灰、未知は「?」＋文字（色のみに依存しない）。時間順と静的依存の矢印は異なるラベル。周回ごとに before→判定→after を展開。同時実行はlane別・因果矢印。比較は同じスロットに処理・データを並べる（片側に無い処理は「なし」）。コードは実行行を強調するがコード自体を改変しない。CLIは縦ASCII＋小型表、Markdownはdiffコードブロック・表・小図、Mermaidは既存保守5種類のみ（TB、escape、実際の描画検証）、HTMLは任意でlocal閲覧、ページ移動やフィルタは同一IRから生成。未描画は明記してASCIIに縮退。

## 5. 架空の出力見本（実測ではない）
対象：関数内1行。仮入力 x = [2,0,5]。
```ts
const out = x.filter(n => n > 0).map(n => n * 2);
```
```text
S01 x = [2,0,5] (number[]) を取得
 ↓
S02 filter: 引数として判定関数を渡す
 ↓
  F1 n=2 → 2>0 true  → [2]
  F2 n=0 → 0>0 false → [2]
  F3 n=5 → 5>0 true  → [2,5]
 ↓
S03 map: [2,5] の各要素を変換
  M1 n=2 → 2*2=4  → [4]
  M2 n=5 → 5*2=10 → [4,10]
 ↓
S04 out = [4,10] を初期化
```
手計算、普通の密な配列・副作用なしという前提。filter全周回完了後map。filter/mapの戻り値は別配列、要素がオブジェクトなら参照共有に注意。n=>n>0 は引数nと式本体、暗黙return、callback呼出元を分解。通常functionとの等価例はthis/arguments/constructibilityが関係しない場合に限る。
| scenario | 初期 | filter | map | 出力 |
|---|---|---|---|---|
| A | [2,0,5] | [2,5] | [4,10] | [4,10] |
| B | [] | [] | [] | [] |
| C | [-1,0] | [] | [] | [] |

式評価は演算子の結合と評価順序を区別。短絡右辺はSKIPPED、throw後の行はUNREACHED（catch/finallyを追跡）。for/whileは反復0回/1回/複数/終了、ネストは [outer,inner]、再帰はframeのpush/popと戻り値、retryはattemptと上限・終了、Promise.allはsettlementと残処理、Reactはrender/commit/effect、キャッシュはhit/miss/TTL、DBはtransaction/rollbackを独立シナリオ化。境界を未確認なら仮説ラベル。各反復は同じsourceSpanを持つ別Step ID。

## 6. 状態、原因、変更の照合
実装状態 implemented/partial/not-found/unknown と検証状態 passed/failed/not-run/unknown は独立。not-foundは検索範囲と方法を添える。仕様欠落はunknown。原因は症状→発生地点→直接原因→最初の逸脱→根本原因候補/寄与因子、仮説の予測/検証/結果/反証。公式情報と実コードの因果を照合し、単なるエラー回避と修復を区別。修正案は同じ入力・初期状態で前後比較、作用/副作用/未解消/回帰テスト・監視を示す。重大度と確信度を別にし、レビューの承認は既存reviewに任せる。

## 7. テスト可能性
IRキー/範囲/辺/入力型/差分行数は機械検査。意味/理由/原理は独立評価者が根拠と比較する。任意表現は同じIRを使う。UIで表示できなくても情報を落とさずASCIIを返す。render確認と動作確認は別。詳細実装時は JSON Schema の版、maxBytes/maxSteps/maxDepth/timeout、adapter capability negotiation、unknown reasonコード、schema migrationを具体化する。
