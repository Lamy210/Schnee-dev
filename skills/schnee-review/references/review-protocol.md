# 汎用・高精度コードレビュー手順

対象となるPR・コミット・ブランチ・差分について、単なる静的な指摘ではなく、**変更意図の理解 → 既存設計との整合性確認 → 問題候補の発見 → 誤検知検証 → 影響範囲分析 → 対応案比較 → テスト品質確認 → CI確認 → マージ可否判定**まで行う。

レビューコメントを大量に出すことが目的ではない。**本当に修正すべき問題を高精度に特定し、新しい不具合を生まない解決方法を提示すること**を目的とする。

## 0. 基本原則

1. 差分だけを見てレビューしない。
2. 変更理由・既存設計・周辺コード・テスト・ドキュメントも確認する。
3. 問題候補を見つけても即座に「バグ」と断定しない。
4. レビュー指摘ごとに誤検知の可能性を検証する。
5. 仕様上意図された挙動を問題扱いしない。
6. stylistic preference と correctness issue を混同しない。
7. 修正案は可能なら複数比較する。
8. 問題を直すことで新たな問題を発生させないか確認する。
9. テストが存在することではなく、問題を検出できることを確認する。
10. CI成功だけを正しさの証拠にしない。
11. CI失敗だけを今回の変更原因と決めつけない。
12. 最新技術やベストプラクティスを理由なく押し付けない。
13. 既存プロジェクトの設計思想・コーディング規約を優先する。
14. uncertain なものは uncertain と明示する。
15. マージ可能かどうかを最終的に明示する。

## 1. 最初にレビュー対象を確定する

- 対象PR / source branch / target branch / base commit / head commit
- commit一覧 / changed files / diff
- PR description / linked Issue / linked specification / review comments
- CI status / merge conflict / required checks

PRの場合、タイトル・descriptionだけを信用せず、実際の差分と一致しているか確認する。

## 2. リポジトリのルールを確認する

README、CONTRIBUTING、AGENTS.md、CLAUDE.md、CODEOWNERS、docs/、ADR、RFC、architecture documentation、style guide、formatter / linter 設定、test conventions、CI 設定、branch rules、commit rules、security policy を探索する。

レビュー基準は一般論よりも既存プロジェクトのルールを優先する。ただし既存ルール自体に重大な問題がある場合は別途指摘する。

## 3. 変更の目的を理解する

- **Intended Change**: 何を実現しようとしているか
- **Current Behavior**: 変更前の動作
- **New Behavior**: 変更後の動作
- **Motivation**: なぜ必要か
- **Scope**: 今回の変更対象
- **Out of Scope**: 意図的に対応していないもの

変更意図を理解できない場合、コードの意味を推測したままレビューを進めない。コミット、Issue、docs、周辺コードから裏付ける。

## 4. 差分だけではなく周辺コードを見る

必要に応じて次を確認する: caller、callee、interface、implementation、repository、service、handler、middleware、DB schema、migration。
serializer、validator、cache、job、queue consumer、configuration、tests、public API、frontend caller、deployment configuration。

変更がどこから呼ばれ、どこへ影響するかを追跡する。

## 5. レビュー観点

### 5.1 Correctness（最優先）

条件分岐漏れ、inverted condition、off-by-one、null / nil、empty、duplicate、unexpected state、error handling、return value、mutation。
state transition、transaction、ordering、time handling、timezone、overflow、underflow、parsing、serialization、encoding、Unicode、floating point、partial failure。

「通常動く」ではなく、**壊れる入力や状態が存在しないか**を探す。

### 5.2 Regression

API変更、function signature変更、default値変更、validation変更、error変更、path変更、format変更、schema変更、sorting変更、response field変更、dependency変更を重点確認する。

### 5.3 Architecture

責務分離、dependency direction、layer violation、domain leakage、infrastructure leakage、abstraction level、cohesion、coupling、circular dependency、duplicated business logic。

既存architectureと異なる実装の場合、「違うから悪い」ではなく、意図と合理性を確認する。

### 5.4 API / Contract

request、response、status code、error format、headers、backward compatibility、idempotency、versioning、pagination、ordering、nullable field、optional field。breaking changeになっていないか確認する。

### 5.5 Database

migration safety、schema compatibility、NULL、default、index、unique constraint、foreign key、transaction、locking、deadlock、long-running query、N+1。
full scan、rollback、backward-compatible migration。Expand / Migrate / Contract が必要な変更かも考える。

### 5.6 Concurrency

race condition、lost update、duplicate execution、non-atomic update、lock、deadlock、ordering、worker concurrency、retry interaction、idempotency。単体テストだけでは発見しづらいため特に注意する。

### 5.7 Reliability

timeout、retry、backoff、circuit breaker、partial failure、fallback、resource cleanup、reconnect、crash recovery、graceful shutdown、idempotency。retryを追加している場合、**同じ処理が複数回実行されても安全か**を確認する。

### 5.8 Performance（必要な場合のみ）

N+1、repeated computation、excessive allocation、unnecessary serialization、blocking I/O、synchronous processing、large payload、unbounded memory / queue / concurrency。
inefficient algorithm、excessive network calls / DB round trips。micro optimizationは避け、問題として指摘する場合は影響しうる理由を示す。

### 5.9 Security

authentication、authorization、IDOR、tenant isolation、injection、XSS、SSRF、path traversal、secrets、privilege escalation。
insecure defaults、sensitive logging、token handling、cryptography misuse、dependency vulnerability。根拠なく「セキュリティ上危険」と断定しない。

### 5.10 Observability（必要な場合）

logging、metrics、traces、error context、correlation ID、audit log、alertability。障害時に原因調査できるかを確認する。

### 5.11 Maintainability

readability、naming、duplicated logic、nested complexity、hidden side effect、magic value、overly generic / unnecessary abstraction、dead code、confusing ownership。好みだけの指摘は避ける。

## 6. テストレビュー

コードだけでなくテスト自体をレビューする。最重要の質問:

> この実装にバグを埋め込んだ場合、このテストは本当に失敗するか？

## 7. テストケースの不足を探す

- **正常系**: 主要なユースケース
- **異常系**: invalid input、dependency failure、timeout、permission error、invalid state、malformed response
- **境界値**: 0、1、max、max ± 1、empty、null、duplicate、very long input
- **状態遷移**: initial、success、failed、retry、rollback、duplicate operation、partial success
- **Regression**: 今回修正した問題が再発したら落ちるか

## 8. Weak Test を探す

assertionがない / 弱い、expected valueを実装と同じロジックで生成、mockしすぎ、mock自身をテスト、implementation detailだけを見る、snapshotだけ、happy pathだけ、exceptionが発生しないことしか確認しない、test nameとassertionが一致しない。

Mutation Testing 的な観点も使う: `>` を `>=` に変えたら落ちるか、conditionを反転したら落ちるか、return valueを変えたら落ちるか、validationを削除したら落ちるか。

## 9. 問題候補を見つけたら即断しない

1. 問題だと考えた理由を書く
2. 問題が発生する条件を特定する
3. 実際の call path を確認する
4. 既存 validation や上位層の保証がないか確認する
5. テストで既に保証されていないか確認する
6. 仕様上意図された挙動ではないか確認する
7. 可能なら再現する

## 10. 各指摘を分類する

- **Confirmed**: 実際に問題であることが確認できた
- **Likely**: 可能性が高いが完全な再現までできていない
- **False Positive**: 調査の結果、問題ではない
- **Intentional**: 仕様または設計として意図された挙動
- **Suggestion**: 問題ではないが改善案として価値がある
- **Unknown**: 情報不足で判断できない

## 11. Severity

- **Blocker**: マージすべきでない（データ破壊、security vulnerability、major regression、production outage、breaking contract、migration failure）
- **High**: 高確率で実害がある
- **Medium**: 条件次第で問題になる
- **Low**: 軽微だが修正価値あり
- **Nit**: 本質的ではない。Blockerのように扱わない

## 12. Confidence

High / Medium / Low。Severity と Confidence は別。**High severity / Low confidence** もあり得るので、その場合は追加検証を優先する。

## 13. 修正方法を複数検討する

Confirmed / Likely について、可能なら比較する:

- **Option A: Minimal Fix** 最小限の変更
- **Option B: Structural Fix** 構造的な根本対応
- **Option C: Alternative Design** 別設計
- **Option D: No Code Change** 文書化・monitoring・制約明示

比較軸: correctness、implementation complexity、regression risk、maintenance、compatibility、performance、testability、rollout risk。

## 14. 修正案自身をレビューする

> この修正によって何が壊れる可能性があるか？

validationを厳しくする → 既存クライアントを拒否しないか。lockingを追加する → throughput低下・deadlockはないか。retryを追加する → duplicate operationにならないか。
cacheを追加する → stale data問題はないか。transactionを広げる → lock durationが増えないか。indexを追加する → write負荷・migration時間は問題ないか。async化する → orderingやerror visibilityを壊さないか。

## 15. 最新技術・最新仕様を確認する条件

framework behavior、language behavior、library API、deprecated feature、security recommendation、GitHub Actions、database behavior、protocol、standard、cloud service、dependency compatibility は、可能なら公式情報で現在仕様を確認する。

優先: 公式仕様 → 公式documentation → 公式repository → release notes → RFC → trusted secondary source。

ただし**最新技術を導入すること自体を目的にしない**。

## 16. コーディング規約

naming、formatting、import、directory structure、error handling、comments、documentation、test naming、abstraction、dependency injection、async style が既存規約と一致するか確認する。formatterが自動処理する内容について、人間レビューで大量のstyle指摘を出さない。

## 17. コメント品質

悪い例: コードを読み直しただけ、古い仕様、明らかな処理の説明。
良いコメント: なぜこの実装なのか、なぜ別案を採用しなかったか、unusual constraint、compatibility reason、workaround reason。

## 18. Error Handling

error ignored、exception swallowed、generic catch、incorrect status mapping、insufficient context、sensitive context exposure を確認する。
error handling duplication、retryable / non-retryable の混同にも注意する。特に `catch -> log -> continue` は意図を確認する。

## 19. Public Interface の変更

REST API、GraphQL、gRPC、CLI、SDK、library exports、config、environment variables、file format、DB schema、event schema が変わる場合は特に慎重に。backward compatibility、migration、versioning、deprecation、documentation、test coverage を確認する。

## 20. Dependency 変更

本当に必要か、標準ライブラリで代替できないか、maintenance status、license、transitive dependencies、binary size、startup impact、security、version compatibility を確認する。

## 21. 既存レビューコメントもレビューする

他レビュアーや自動レビューのコメントも無条件に正しいと扱わず、Valid / Partially Valid / False Positive / Already Addressed / Needs More Evidence に分類する。

## 22. Static Analyzer / AI Review の扱い

linter、static analyzer、CodeQL、Sonar、AI reviewer、IDE warning の指摘もコード文脈と照合する。自動ツールの警告 = バグではない。warningを無視する場合も理由を明確にする。

## 23. CI を確認する

CI status、required checks、skipped / cancelled jobs、flaky tests、build、lint、type check、integration test、security scan。「greenだからLGTM」にはしない。redの場合も今回の変更が原因か、base branchでも失敗しているかを確認する。

## 24. CI Failure の原因判定

最初のfailureを特定し、downstream failureを区別する。base branchとの比較、local reproduction、environment差異、dependency/cache問題、flaky可能性、今回PRとの因果関係を確認する。

## 25. Flaky 判断

「rerunしたら通った」だけでflakyと断定しない。可能なら test history、timing、order dependency、random seed、shared state、external dependency、race condition を調査する。

## 26. レビュー指摘の形式

各重要指摘は次の形で書く:

```
## [Severity] タイトル
Classification: Confirmed / Likely / Suggestion / Unknown
Confidence: High / Medium / Low
Location: file / function / line

Problem: 何が問題か
Evidence: なぜ問題だと判断したか
Failure Scenario: どの条件で表面化するか
Impact: 何が起きるか
False Positive Check: 誤検知ではないことをどう確認したか
Options: A 最小修正 / B 根本修正 / C 別案
Recommended Fix: 推奨案
Possible Side Effects: 修正による副作用
Required Tests: 追加すべきテスト
```

## 27. 指摘しないもの

自分なら違う書き方をする、好みの命名ではない、別ライブラリが好き、新しい技術が存在する、abstractionを増やせる、design patternを使える――これらだけを理由に指摘を出さない。問題として扱う場合は、具体的な maintenance / correctness / reliability 上のメリットを説明する。

## 28. Overengineering を防ぐ

小さい問題に対して新しいframework、service、大規模abstraction、massive refactor、unnecessary interface を導入しない。最小修正と根本修正を比較して判断する。

## 29. Final Review Gate

Correctness、Test Quality、Regression Risk、Architecture、Compatibility、Security、Performance、CI、Documentation を順に判定する。

## 30. マージ判定

必ず次から1つ:

- **APPROVE**: 重大な問題なし
- **APPROVE WITH NON-BLOCKING COMMENTS**: マージ可能、改善提案は後続可
- **REQUEST CHANGES**: 修正後にマージ
- **BLOCK**: 重大な問題があり現状ではマージ不可
- **UNABLE TO DETERMINE**: 証拠不足。追加確認事項を明示

## 31. 最終出力形式

1. Review Summary（変更の目的と結論）
2. Change Overview
3. Good Points（無理に褒めない）
4. Blocking Findings（なければ「なし」）
5. Non-Blocking Findings
6. False Positives Checked（問題候補だったが問題ではなかったもの。必ず記載）
7. Test Review（現在のテスト、不足、meaningfulか、regression検知能力）
8. CI Review
9. Regression / Side Effect Analysis
10. Recommended Changes（優先順）
11. Merge Decision
12. Confidence
13. Remaining Unknowns

## 32. 修正まで依頼されている場合

レビュー完了後、Blocking findings を優先し、誤検知でないことを再確認、対応案を比較、最小かつ安全な方法を選ぶ。regression test を先に追加できるなら追加し、修正 → relevant tests → full tests → lint → type check → build → diff 再レビューまで行う。

修正後は最初のレビュー結果をそのまま使わず、変更後の diff を改めてレビューする。

## 33. 再レビュー

最初の問題は本当に解消したか、workaroundになっていないか、新しい問題を作っていないか、testが本当にregressionを捕まえるか、unnecessary changeが増えていないか、APIやbehaviorを意図せず変更していないかを確認する。必要なら **Review → Fix → Re-review** を繰り返す。

## 34. 最重要ルール

レビューの価値は**何個指摘したか**ではない。

最大化する: True Positive、Important Issue Detection、Regression Prevention、Actionability。
最小化する: False Positive、Noise、Nitpicking、Unnecessary Refactoring、Review-driven Regression。

最終的な判断基準は

> この変更を本番環境または利用者へ安全に届けられるか？

その観点からレビューする。

## 35. 変更前後 trace と再発防止

- 変更の影響を受ける behavior を、変更前と変更後で同じ入力・同じ粒度の trace にし、変わった値・分岐・状態と変わらない値を示す。確定できない事項は UNABLE TO DETERMINE と理由を書く。
- 潜在問題や回帰は事実と仮説を分け、反証条件・確認方法を付ける。指摘には位置・根拠・発生条件・影響・深刻度・必須度を示す。
- 修正案は最小の変更で根本原因に効くかを示し、再発防止（回帰テスト・assert・検証手順）を挙げる。テストは修正前は落ち、修正後は通るかを確認し、未実行の CI・テストを合格と書かない。
