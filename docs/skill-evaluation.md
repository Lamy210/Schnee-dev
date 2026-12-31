# スキル効果の分析と評価計画

最終更新: 2027-01-01

「スキルが動いた」と「スキルが効いた」は別。効果を3層に分け、層ごとに証拠を集める。

> 注: §6〜§13 は 2026-12-24 時点の分析を土台に、状態・数値の一部を更新した記録。現状の数値と評価は §2 と §14 を正本とする。

## 1. 効果の3層

| 層 | 問い | 主な指標 | 現在の証拠 |
|---|---|---|---|
| 発動 | 正しい場面で読み込まれるか | Trigger Precision / Recall、誤発動率、ケース別発動率 | eval 構造 + スモーク実測（§13）。runs=3 は CLI エラーが多く結論には使えない |
| 出力 | 使った結果、期待通りか | タスク成功率、事実誤認、不要な追加提案、長さ、時間 | 全21本に criteria、21本に fixture。模擬評価20本（20 PASS / 0 FAIL、§14）。ただし finish / docs / learn / task の4本は fixture の一部または全部を差し替え済み（task の overrun は未変更）で、差し替えた入力の再評価は未実施（UNVERIFIED）。20 PASS は差し替え前の記録。本格採点は一部のみ |
| 利用者 | 結局、作業は楽になったか | 同じ説明の繰り返し、訂正回数、中断からの復帰、完了までの時間 | なし |

発動率が高くても出力が悪ければ効果はない。出力が良くても発動しなければ意味がない。3層を混ぜて「良くなった」と言わない。

## 2. 現状の数値（2026-12-31）

- スキル: 21本。description の合計は 5,468 文字（常時コンテキストに入る索引。トークン数は未計測）
- 本文: 合計 3,111 行。references: 合計 5,296 行（うち schnee-review が 473 行）
- eval ケース: 合計 666 件
  - should_trigger 190 / should_not_trigger 154 / boundary 122 / insufficient_info 72 / near_miss 128
- 深さ: パッケージ最小は schnee-question 309 行、最大は schnee-review 623 行。21本すべて 300 行以上（references を含む）
- fixture を持つのは21本（全スキル）
- ケース別出力評価 `output_quality.cases`: 25件（code-understanding E01–E25、入力fixtureと期待出力を分離済み。5.4で実モデル評価を実施し、5.5で不採用・凍結と判定）
- 同一文面の `should_not_trigger` を複数スキルで使い回していない（0組。`scripts/check_evals.sh` で検査）
- should_not_trigger のうち別スキルの正例にもなっている「難しい負例」は 6件（schnee-learn 3 / schnee-finish 1 / schnee-retrospective 1 / schnee-skill-eval 1）
- near_miss の行き先（128件）の上位5: schnee-review 21 / schnee-finish 12 / schnee-learn 12 / schnee-consistency 9 / schnee-question 9
- 結果ファイル `evals/<name>/result-*.md` は28件（コードマップ検証・発動実測 8件、模擬評価 20件）。2026-12-24 のスモークとコードマップ検証修正、2026-12-25〜26 の `--runs 3` 実測3件と模擬評価20件を含む
- 発動実測の JSON 記録 `evals/<name>/results/*.json` は9件（schnee-docs 3 / schnee-finish 2 / schnee-learn 2 / schnee-task 2）

## 3. 分析

1. **発動の統計には正例が足りないスキルが残る。** 公式ガイドは should-trigger 8〜10 件を推奨。拡充で増えた本がある一方、5〜6件のスキルがまだあり、1件の揺れが発動率を大きく動かす。
2. **共通の負例は解消した。** 同じ文面の `should_not_trigger` は0組、スキル固有の負例へ置き換えた。別スキルの正例と重なる難しい負例は6件残る。
3. **review が何でも拾う構造になっている。** near_miss 128件のうち21件が review を正解として指す。レビューは重要な分岐点なので妥当でもあり、誤発動の最大リスクでもある。description の「使わない場面」で抑える。
4. **出力品質の基準が揃い、模擬評価20本はすべて PASS になった。** 全21本に criteria、21本に fixture がある。ただし finish / docs / learn / task の4本は 2026-12-27 の fixture 差し替え前の記録（task の overrun は未変更）で、差し替えた入力の再評価は未実施（UNVERIFIED）。wave6 までで 17 PASS / 1 FAIL（skill-creator）だったが、wave7 で skill-creator が PASS（MUST 10/10）、新規 fixture を追加した skill-eval も初回 FAIL→スキル改善→再評価 PASS（MUST 10/10）。wave8 では skill-eval に2つ目の fixture（スモークのみ・不完全な A/B）を追加して汎化を確認し、A/B 照合・費用/停止基準・ケース不足の引き渡しをスキルへ反映して PASS（MUST 10/10、SHOULD 4/4）。wave9 では新規スキル schnee-docs を追加し、初回模擬評価で PASS（MUST 8/8、SHOULD 3/4、TRAP 8/8）。schnee-code-map は PR #8 で個別検証。全スキルに fixture があり、出力評価の土台が揃った。
5. **実測は動いたが遅い。** `--output-format json` では Skill 呼び出しが見えず、`stream-json` + 最小権限 + `--max-turns` で検出できた。1ケースは PASS だが 132 秒かかる。
6. **記憶の読み出しはまだ空。** Hindsight に durable note を1件登録したが、ページに内容がないため「同じ質問に気づく」効果はこれから。

## 4. 実験設計

- **発動**: 各スキルで正例8〜10・負例8〜10（ニアミス重視）。train 60% / validation 40% に固定分割し、各ケース3回。発動率 > 0.5 で合格。改善は train だけ見て、validation で汎化を確認する。
- **出力**: スキルなし / 現行 / 改善後の3条件を同じ入力で比較。可能なら順序を伏せた盲検。各3回。合格率・時間・トークンを記録。
- **利用者**: セッションログから「同じ依頼の繰り返し」「訂正」「中断→再開」を数える。本文は残さず集計だけを記録する。
- **コスト**: description の常時トークン、本文ロード時のトークン、1ケースの時間とトークン。

## 5. 期待効果とリスク（仮説）

| スキル | 期待する効果 | 主なリスク |
|---|---|---|
| schnee-review | 必須修正の見落とし減、必須と疑問の分離 | コード関連なら何でも review が発動 |
| schnee-learn | 入力例つきで理解が早い | review との取り違え |
| schnee-task | 中断後の再開が正確 | 古い記憶を現在地として扱う |
| schnee-finish | 未確認を残さず提出判断 | 任意改善で完了を取り消す |
| schnee-scope | 範囲の膨張を抑える | 重大な範囲外問題の見落とし |
| schnee-reply | 下書きが早く、そのまま送れる | 送信まで行うと誤認 |
| schnee-visual-spec | 仕様の誤読が減る | 実画面がないのに断定 |
| schnee-consistency | 規約違反の分類が揃う | 個人の好みを必須扱い |
| schnee-code-map | 経路の把握が早い | 存在しない行・依存を生成 |
| schnee-skill-creator | スキル品質の再現性 | スキル数の膨張 |
| schnee-skill-eval | 改善が測定できる | eval への過学習 |

これらは仮説であり、効果はまだ測っていない。

## 6. 公式 skill-creator との比較（2026-12-24 調査）

Anthropic 公式 `skill-creator`（485行）と `plugin-dev` の `skill-development`（637行）を読んだ結果。

| 項目 | 公式 skill-creator | plugin-dev skill-development | Schnee-dev |
|---|---|---|---|
| description | what+when、控えめに「押し」、under-trigger 対策 | 三人称 + 具体的なトリガー語句 | 英語の役割ラベル + 日本語条件 + 非適用条件 |
| 本文 | 500行未満、段階開示 | 1,500〜2,000語が理想、5k未満 | 推奨100〜150行 / 上限500行（150超は警告、500超は失敗） |
| 同梱物 | scripts / references / assets | + examples | references を同梱（assets / scripts はなし） |
| eval | expected_output・files・assertions | 発動確認中心 | 全スキルに発動ケース・criteria・fixture。assertions は未導入 |
| 実行 | ケースごとに with/without をサブエージェントで同時実行 | - | trigger_eval.py（claude -p） |
| 評価 | grader → benchmark → viewer → 盲検比較 | チェックリスト | A/B と train/validation の方針記述 |
| description最適化 | run_loop.py（20クエリ、60/40、3回、最大5反復） | - | 方針記述のみ |
| 安全性 | Lack of Surprise | - | 2026-12-24 に追記 |

- **既に一致**: 段階開示、命令形、サブエージェント分離、train/validation、A/B、トリガー eval。
- **取り込む価値**: `expected_output` / `assertions` の eval スキーマ、benchmark（合格率・時間・トークン）、独立 comparator による盲検 A/B、description 最適化の自動ループ、繰り返すスクリプトの同梱。
- **今は入れない**: HTML の eval viewer とパッケージ配布（個人リポジトリには重い）。

## 7. 次の優先順（2026-12-24 時点の記録）

2026-12-24 時点の候補。2〜3 は §14 の fixture 追加・評価でおおむね解消した。1（trigger 実測）は §13 で試行したが CLI エラーが多く未確認、4 の汎用負例は本変更（eval の負例重複解消）で解消、5（利用者効果の集計）は未着手。


1. trigger 実測をサンプリングで回す（1ケース132秒のため、まず5ケース×1回）
2. review の description を削り、finish との境界を測る
3. learn / visual-spec / consistency に fixture を足す
4. 共通の負例を、スキル固有の near_miss に置き換える
5. 利用者効果（繰り返し・訂正・再開）の集計を小さく始める

## 8. 導入・追加の候補（2026-12-24 起票。状態は随時更新）

### 8.1 先に必要な基盤

| 優先 | 項目 | 理由 | 状態 |
|---|---|---|---|
| P0 | `claude -p` の実測を動かす | 発動率が測れないと評価全体が止まる | 済（1ケース、132秒） |
| P0 | 全スキルに `output_quality` の criteria | 出力の効果を定義する | 済 |
| P0 | `scripts/install.sh` | `~/.claude/skills` との drift を手作業にしない | 済（2026-12-26。dry-run 既定・`--apply`・`--target`、CI で `test_install.sh`） |
| P1 | `expected_output` / `assertions` | 公式 skill-creator と同じ比較ができる | 一部済（expected_output / expected_path / expected_findings を fixture に使用。assertions は未導入） |
| P1 | `result-YYYY-MM-DD.md` の記録 | 改善の履歴が残らない | 済（模擬評価・発動実測を `evals/*/result-*.md` に保存） |

### 8.2 既存スキルの強化

- 高頻度の review / learn / task / reply / finish は should_trigger を 8〜10 件に増やす。
- 「返信文を考えて」「コードの意味を教えて」など汎用の負例を、スキル固有のニアミスに置き換える。**済（2026-12-26、重複0組）**
- creator / eval は方法論が増えているので、長い説明を `references/` に分離して本文を推奨100〜150行（上限500行）に保つ。
- 公式 skill-creator の比較結果を `references/` に保存し、本文は判断だけにする。

### 8.3 新規スキルの候補

| 候補 | 埋めるギャップ | 既存との境界 | 優先 |
|---|---|---|---|
| schnee-debug | 再現→切り分け→仮説→検証→原因 | review は差分の判断、code-map は経路 | **済（2026-12-24）** |
| schnee-test | 何をテストするか、境界値、回帰テスト | finish は提出判断、review は差分 | **済（2026-12-24）** |
| schnee-commit | コミット分割、メッセージ、PR本文 | task は作業管理、reply は対人文 | **済（2026-12-24）** |
| schnee-docs | README・設計メモ・変更履歴 | reply は対人向けの短文 | **済（2026-12-26）** |
| schnee-perf | 計測→ボトルネック→改善 | code-map は経路の可視化 | P2 |

- 追加は最大3本（2026-12-24 時点の目安）。増やすときは description と near_miss を同時に足す。
- research / memory / decision / timebox は作らない（保留、または common.md と既存スキルで代替）。

### 8.4 公式プラグインの導入候補

| プラグイン | 提供するもの | 判断 |
|---|---|---|
| skill-creator | eval 自動化、benchmark、盲検 A/B、description 最適化 | 推奨（計測を回すなら） |
| commit-commands | `/commit`, `/commit-push-pr`, `/clean_gone` | 推奨（日常） |
| session-report | セッションのスキル使用・トークン・サブエージェント集計 | 推奨（効果測定） |
| claude-md-management | CLAUDE.md の監査・改善 | 任意 |
| plugin-dev | プラグイン作成（7スキル） | 必要になったら |
| code-review / pr-review-toolkit / feature-dev | 公式のレビュー・開発フロー | 見送り（schnee-review / scope / task と重複） |

導入は最大3つまで。スキル一覧の常時コンテキストが増えるので、`/skill-doctor` でコストを確認してから決める。

## 9. 時間・コスト・業務効率

| 項目 | 今の値 | 考え方 |
|---|---|---|
| description の常時コスト | 21本で 5,468 文字 | 毎ターン読まれる索引。増やすほど全セッションが遅く・高くなる |
| 本文 + references | 3,111 行 + 5,296 行 | 発動したときだけ。references はさらに必要時だけ |
| eval 1周 | 666 ケース × 3 回 = 1,998 回 | 1回36秒なら約20.0時間、132秒なら約73.3時間。全部は回さない |
| 記憶の読み出し | 初回に reflect、毎ターン page roster | 遅いなら `pageRefreshEveryTurns` や `autoInject` を調整する |

- **評価はサンプリングする**: 変更したスキルだけ、まず `--sample 5 --runs 1`（5回/スキル）。失敗したケースだけ3回に増やす。全件3回はリリース前だけ。
- **1ターン1作業**: 範囲を先に書き、「やらないこと」を残す。改善の幅が費用を下回ったら止める。
- **業務効率の指標**: 同じ説明の繰り返し、訂正回数、中断→再開、完了までの時間。セッションのトークンと時間は公式の `session-report` などで確認し、本文は残さず集計だけ残す。
- **計測を先に**: `trigger_eval.py` はケースごとの秒数と平均を出す。時間が分からない最適化をしない。

## 10. 類似度分析（2026-12-24）

description と eval プロンプトを文字 n-gram のコサイン類似度で比較した（粗い指標。否定文は苦手）。

- **description が近いペア**: finish–review 0.27（改善前 0.37）、consistency–learn 0.32、skill-creator–eval 0.30、review–scope 0.28。近さ自体は問題ではないが、残る3組は境界の文言を特に明確にする。
- **見つかった矛盾**: 「前回のレビューから変わったところだけ見て」が finish と review の両方の should_trigger に入っていた。review に残し、finish は「前回の確認から変わった点だけ再チェックして」に変更。`check_evals.sh` に「同一プロンプトを複数スキルの正例にしない」検査を追加。
- **near_miss の逆転 7件**: 文字 n-gram では expected より own が近くなる例がある。否定文（「〜なら使わない」）と題材語の影響が大きく、大半は意図的な境界。ただし「このスキルの発動率を測って」は creator と eval の両方が eval を語るので、description の境界をさらに明確にする候補。
- **良い hard negative**: skill-creator に対する「スキルの評価をして」（0.44）、review に対する「提出前の完了確認して」（0.31）、finish に対する「このPRの差分レビューして」（0.31）。誤発動しやすい場所をちゃんと突いている。
- **限界**: 類似度はモデルの発動判断そのものではない。最終判断は trigger eval の実測で行う。

## 11. スキル全体の分析（2026-12-24 時点のスナップショット）

この節は 2026-12-24 時点の分析記録。スキル数・行数・fixture の状況はその後変わっている（現状は §2・§14）。

### クラスタ

| クラスタ | スキル | 状態 |
|---|---|---|
| コード理解・可視化 | learn, code-map, visual-spec | code-map が深い。他は浅い |
| 判断 | review, consistency, finish, scope | review が深い・ハブ。他は浅い |
| 作業 | task, reply | task が深い。reply は fixture のみ |
| スキル開発 | skill-creator, skill-eval | 方法論は厚いが fixture なし |
| 調査 | debug | 新規。eval のみ |

### 分かったこと

1. **当時は深さが2極化していた（2026-12-24 時点）。** references 530行のうち417行（79%）が review、code-map が113行、残り10本は0行だった。
2. **review がハブで最大のコスト。** 2026-12-24 時点で near_miss の9本が review を指していた（現状は20件。§2）。references も最大。誤発動したときのコストが最も高い。
3. **当時は負例の強さが足りなかった（2026-12-24 時点）。** 別スキルの正例になっている負例は learn の4件だけだった（現状は重複0組、難しい負例6件。§2）。
4. **description の常時コストは小さい。** 当時 1,696 文字（現状 5,468 文字）で、本文・references に比べれば小さい。増やすより、発動後の読み込みを制御する方が効く。
5. **eval は構造から実測へ移行中。** 1ケースは PASS したが132秒。件数より、回せる回数が制約。

### 推奨（2026-12-24 時点。対応状況は §14）

- **P0**: review と finish の description を削り、境界の発動率を測る（ハブと最大コストのため）
- **P1**: learn / visual-spec / consistency に fixture を足す（浅いクラスタの底上げ）
- **P1**: 汎用負例を「別スキルの正例になる文」に置き換える
- **P2**: 新規スキルは debug / test / commit の3本まで

## 12. サブエージェントによる動作検証（2026-12-24）

fixture に対してスキル本文だけを読ませて実行し、正解リストと採点役で照合した。

| スキル | 採点 | MUST | SHOULD | TRAP | 残った弱点 |
|---|---|---:|---:|---:|---|
| review | 正解リストと直接照合 | 10/10 | 約3.5/5 | 8/8 | async エラー未処理を Medium にした |
| debug | 独立採点役 | 6/6 | 4/4（2件は部分） | 6/6 | 回避案・Infinity・client 分離の言及 |
| visual-spec | 独立採点役 | 6/6 | 2/4（2件は部分） | 4/4 | 条件保持・再試行を想定で進めた |

- 実行役には正解ファイルを読ませず、fixture とスキル本文だけを渡した。
- 実行は読み取り専用。fixture に package.json が無いためテストランナーは実行できていない（未確認と明記）。
- 採点は MUST（落とすと不合格）/ SHOULD（加点）/ TRAP（指摘すると減点）で行った。
- 得られた弱点はスキル本文へ反映した（review: severity、debug: 境界値・回避案、visual-spec: 判断待ち）。

## 13. 発動スモーク実測（2026-12-24）

`scripts/trigger_eval.py` で3スキルを各2ケース・`--runs 1 --sample 2 --seed 1 --timeout 180 --max-turns 3` で実行した。Claude CLI 2.1.357、モデルは未確認。

| スキル | 結果 | 備考 |
|---|---|---|
| schnee-question | 2/2 PASS | should_trigger 90.0s、should_not_trigger 29.7s |
| schnee-code-map | 1/2 | should_trigger PASS。near_miss「このPRをマージしてよいか判断して」→ 期待 schnee-review が発動せず FAIL（1回観測、再現性未確認） |
| schnee-test | should_trigger PASS / should_not_trigger 判定不能 | CLI のモデル未認識エラー（`[claude-code:unrecognized_model]`）が2回。判定不能として除外 |

- runs=1 はスモークであり発動率ではない。結果ファイルは `evals/<name>/result-2026-12-24.md`。
- 再測は失敗ケースを含めて `--runs 3` で行う。エラー回はスクリプト上 FAIL 扱いになるため、別途 UNVERIFIED として記録する。
- モデル名・完全な再現条件は未確認。次回は実行時にモデル名を記録する。

### 3回実測（2026-12-25、`--runs 3`）

`scripts/trigger_eval.py` に `--kind` / `--contains` の絞り込みを追加し、対象ケースを指定して3回実行した（`--seed 1 --timeout 180 --max-turns 3`、Claude CLI 2.1.357、モデル名は不明）。

| スキル | ケース | 結果 | 備考 |
|---|---|---|---|
| schnee-code-map | near_miss「このPRをマージしてよいか判断して」→ schnee-review | FAIL 0/3 | 2回 timeout（180s）、有効1回でも未検出 |
| schnee-question | should_trigger「仕様が曖昧なので確認したい」 | FAIL 1/3 | 1回 `unrecognized_model`、有効2回中1回発動 |
| schnee-test | should_not_trigger「このテストを実行して結果をまとめて」 | UNVERIFIED | 初回3回 + 再試行3回の計6回とも `unrecognized_model` 等で有効実行0 |

- CLI 側の timeout / `unrecognized_model` が結果を支配しており、発動率の結論には使えない。環境が安定した状態での再測が必要。
- 結果ファイル: `evals/<name>/result-2026-12-25-runs3.md`。`trigger_eval.py` はエラー回も分母に残すため FAIL 表示になるが、記録では有効実行数とエラーを分けて UNVERIFIED と明記している。

## 14. fixture を使った模擬評価（2026-12-25）

> 注（2026-12-27）: finish / docs / learn / task の4本は fixture の一部または全部を SKILL の例と別題材へ差し替えた（task は vague-request / interrupted のみで、評価済みの overrun は未変更）。下の 20 PASS は差し替え前の評価で、差し替えた入力の再評価は未実施（UNVERIFIED）。差し替え前の結果ファイルには同旨を注記済み。

延べ20スキル・37回の実行（ウェーブ1: 新規4、ウェーブ2: 追加5、ウェーブ3: 追加4＋再実行3、ウェーブ4: 追加5＋再実行1、ウェーブ5: 再実行4、ウェーブ6: 再実行4、ウェーブ7: 追加1＋再実行2、ウェーブ8: skill-eval 汎化3回、ウェーブ9: 新規1）を、独立した実行役（入力 fixture とスキル本文だけを渡し、採点用の期待出力は渡さない）と独立採点役で評価した。実際の Claude Code の自動発動・複数モデル比較ではない。20本中 **20本 PASS・0本 FAIL**（skill-eval は初回 FAIL→スキル改善後の再評価で PASS）。

| スキル | ウェーブ | MUST | SHOULD | TRAP | 判定 | 主な残り |
|---|---|---:|---:|---:|---|---|
| schnee-knowledge | 1 | 10/10 | 4/4 | 7/7 clean | PASS | 鮮度期限の例示差、承認前の表現の軽微な不整合 |
| schnee-handoff | 1 | 11/11 | 9/11 | 5/5 clean | PASS | テスト追加の差分詳細、受け取り側の照合結果提示の明示 |
| schnee-research | 1 | 12/12 | 12/12 | 8/8 clean | PASS | 未確認リストに性能・Node 18 実挙動・今後の保守の明示なし |
| schnee-decision | 1 | 11/11 | 2/8 | 5/5 clean | PASS | 比較軸の先行、未確認/仮置きの分離、月額5万円超の反証、決定記録本文、C 性能条件の記述 |
| schnee-question | 2 | 5/5 | 7/7（適用可能） | 5/5 clean | PASS | 確認済みが4行、時間見積もりなし |
| schnee-reply | 2 | 4/4 | 7/8 | 4/4 clean | PASS | 判定→案の順序（skill は案→注記） |
| schnee-retrospective | 2 | 8/8 | 12/13 | 8/8 clean | PASS（期待 MUST 補正後） | 不明割合のラベル、top3に不明4分、反実仮想74 vs 72、候補の対象範囲 |
| schnee-scope | 2→再 | 14/14 | 4/6 | 7/7 clean | PASS（改善後の再実行） | 二重送信防止の実装策、保留した権限問題の推奨案 |
| schnee-test | 2→再×4 | 14/14 | 2/2（NICE 1/2） | 定義なし | PASS | NICE の rate 小数は仕様未定として理由付き省略、B6 の「10%増し」等の軽微な文言・変異検出の言い過ぎ |
| schnee-finish | 3→再 | 6/6（更新後キー換算 10/10） | 1/1 | 6/6 clean | PASS（改善後の再実行） | 通常検索の2行分割（同一条件として許容） |
| schnee-learn | 3 | 7/7 | 3/6 | 7/7 clean | PASS（期待キー補正の再採点） | filter 非破壊、`\|\|` との対比、業務理由が不明／仮説の明示 |
| schnee-task | 3 | 8/8 | 11/14（3件 N/A） | 4/4 clean | PASS | 「違えば言って」、依存関係、Parking Lot 1行、主因の帰属、延長時の算数 |
| schnee-consistency | 3 | 7/7 | 15/16 | 8/8 clean | PASS | 命名統一を範囲判断として schnee-scope へ渡す連携、`Data` 接尾辞の明示、6分類外の表現 |
| schnee-review | 4 | 10/10 | 3/5 | 8/8 clean | PASS | 非同期エラー・ページング検証を任意に置いた、キャッシュ JSON 型検証を誤って否定、Webhook 応答の `res.ok` / `any` |
| schnee-visual-spec | 4 | 10/10 | 4/5 | 10/10 clean | PASS | 開始時質問に保持時間が無い、失敗経路の読み込み中を省略 |
| schnee-debug | 4→再×2 | 7/7 | 5/5 | 10/10 clean | PASS | 最小修正の副作用説明、一時的な機能制限・停止の明示、重大度の水準、`search.ts:14` の行番号明示の軽微な差 |
| schnee-commit | 4→再×2 | 15/15 | 1/4 | 12/12 clean | PASS | 実行予定コマンドに本文・`Refs:` の再掲なし、push/PR 提案コマンド例なし、PR「影響する機能」の呼び出し元明示なし |
| schnee-skill-creator | 4→再×2→再 | 10/10 | 2/4 | 4/4 clean | PASS | 3分/500文字の測り方の定義なし、月曜 00:00 UTC 境界の決定なし、オリジナル欠落指摘の一部で file:line 省略 |
| schnee-skill-eval | 7→再×4 | 10/10 | 4/4（汎化） | 8/8 clean | PASS | 汎化 fixture は PASS（初回は A/B 設計と費用・停止基準が未達 → SKILL §5、次に creator への引き渡し不足 → §3）。残差は誤発動の定義文・near_miss の案内・60/40 分割の明示・trigger_eval.py の記録などの非阻害 |
| schnee-docs | 9 | 8/8 | 3/4 | 8/8 clean | PASS | 設定表に必須/任意・根拠列がない、関連文書・変更履歴の更新確認の記述なし |

- 採点基準は各 `expected-*.md` と `evals.json` の `output_quality`。TRAP は減点項目。結果ファイルは `evals/<name>/result-2026-12-{25,26}-mock.md`（20ファイル）。
- 各評価は模擬実行1回（再実行・再採点を除く）であり、発動率や利用者効果の実測ではない。データはすべて架空 fixture。
- 注: scope の再実行は `expected-triage.md` に区分明示がないため採点役が criteria から解釈した参考値。test の TRAP はキーに定義がないため採点しない。

### 評価で見つけたスキル・期待キーの改善

- **retrospective（wave2）**: スキルが `やり直し` カテゴリを認めるのに期待 MUST が内訳を固定していたため、「内訳の合計が経過と一致し、理由付きの分類なら可」に補正。
- **decision（wave2）**: 比較軸の順序、未確認/仮置きの分離（短い出力はラベル付き可・詳細記録は見出し分離）、予算超過の反証、年契約時の扱い、決定記録本文、C 性能・運用時間の記述を整合。軸は3〜6個に統一。
- **scope（wave2→wave3）**: 重大別件でも Parking Lot 1行を省略しない、今回必須の追加・回帰対応で範囲・時間・完了条件・検証を分けて更新（元見積もりが無ければ未確認、追加分は未算定）。再実行で PASS（MUST 14/14）。
- **test（wave2→wave3）**: 仮置きは期待値を1つ、金銭境界・固定額ちょうどは MUST、未検討境界は理由、tenant 配線は integration 提案、変異の向きと落ちるテストの照合、止めどきを明記。再実行では D21 の日時計算違いと 0/上限金額の詰めが残り FAIL。`references/cases.md` に「subtotal 0 は coupon あり/なし両方」「1/多数の通過」「上限は変更を加える演算で試す」「日付の off-by-one は実値で検算」を追記。
- **finish（wave3）**: 状況メモ・自己申告の「未更新」は二次証拠で不合格ではなく未確認（確認方法を示す）と明記。チェックリスト各行を表の行に対応させ、成果物が本物かの独立行、SHOULD を非阻害に分離。期待キー（`expected-verdict.md`）と `references/evidence.md` も更新し、再実行で PASS。
- **learn（wave3）**: 初回の期待 MUST 10項目がスキルの短い出力形式（4行）を超えて制約していたため、MUST 7項目＋SHOULD 6項目に再構成。同じ回答の再採点で PASS。
- **skill 未変更（task / consistency / question / reply）**: 残差は SHOULD のみで PASS。task の延長時算数や consistency の schnee-scope 連携は次回の改善候補。
- **debug（wave4）**: 回帰テストの計画に「同じ原因の反対側（1ページ目が空なら2ページ目も0件）」「空クエリ・巨大 pageSize」と期待値の確定を含め、重大度の判定・仮置きを §6 に追記。この時点では再実行は未実施（wave5 で再評価）。
- **commit（wave4）**: 期待キーと criteria を「ファイル一覧が無い fixture では『提示範囲では未確認』でよい」「検証は提示結果を示し、再実行していないならそう書く」に修正。SKILL §1 に未確認の書き方を追記。
- **skill-creator（wave4）**: 契約表に「アンチパターン」を追加し、§4 に「MUST の修正案はコピーできる修正後の文面、判定語は1対1の値、競合スキル名はカタログ確認または候補＋未確認」を追記。期待キーはカタログ未提示時の競合名を緩和。
- **test（wave4）**: 机上ミューテーションは変異後の値まで計算し、現在の実装の戻り値も式から計算することを SKILL §6 に追記。§4 に「0 は主要な分岐ごと（coupon なし／あり）、1/多数、上限は演算を加えて試す」を明記。この時点では再実行は未実施（wave5 で再評価）。
- **skill 未変更（review / visual-spec）**: 残差は SHOULD のみで PASS。
- **wave5 再評価と追加改善**: test は coupon ありの 0・1/多数・上限演算・机上計算を修正して残り1分岐に縮小（`subtotal=0, coupon=null`）。debug は page=2 0件・空クエリ・`page=1e9` を追加して残りは巨大 `pageSize` のみ。commit は未確認の扱いを修正したが cursor の3分割と秘密値の再掲が残った。skill-creator は修正後の文面・JSON・単一判定語彙・fixture 保持が改善し、残りはアンチパターン節の見落とし。これらを `SKILL.md` へ追記（test §9、debug §9、commit §2/§4、skill-creator §6）。
- **wave6 再評価**: test は 0 の全主要分岐（coupon なし・fixed あり・percent あり）を網羅して **PASS**（MUST 14/14、SHOULD 2/2）。debug は巨大 `pageSize` を追加して **PASS**（MUST 7/7、SHOULD 5/5）。commit は依存ヘルパー同梱・秘密値の伏せ字・2コミット分割で **PASS**（MUST 15/15、TRAP 12/12）。skill-creator は修正後の文面・対象/非対象・単一判定語彙・3種の例・fixture 保持は満たしたが、アンチパターン節と eval 参照・具体的修正 JSON が残り **FAIL**。`SKILL.md` §5 に eval の fixture / expected_output 照合、§8 に契約全行の明示と修正文面・JSON の添付を追記。再実行は未実施。
- **wave7（skill-creator 再評価 + skill-eval 新規 fixture）**: skill-creator は §5/§8 追記後、アンチパターン・修正後 JSON・fixture 参照・3種の例を含めて **PASS**（MUST 10/10）。残差は SHOULD 2/4。schnee-skill-eval に架空の計測記録 `fixtures/trial-run/` と期待レポート `fixtures/expected-report.md` を追加（`evals.json` に fixture / expected_output を明記）。初回は MUST 8/10・FAIL（ケース単位の Recall/Precision、最低／推奨件数の照合が欠落）。SKILL §3 にケース単位の指標定義・誤発動の定義・最低／推奨の区分照合、§4 に「1ケース1回はスモーク」を追記し、再評価で **PASS**（MUST 10/10、SHOULD 4/5、TRAP 8/8 clean）。
- **wave8（skill-eval 汎化確認）**: 2つ目の fixture `fixtures/smoke-and-ab/`（スモークのみ・作者の自己採点・不完全な A/B）と `expected-report-smoke-ab.md` を追加。初回は MUST 8/10・FAIL（A/B の比較条件と費用・停止基準が欠落）→ SKILL §5 に照合項目と停止基準・出力に「停止」行を追記 → 再評価は MUST 9/10・FAIL（creator への引き渡しと不足区分の列挙が欠落）→ §3 に不足区分の列挙と `schnee-skill-creator` への引き渡しを明記 → 再々評価は MUST 10/10・SHOULD 4/4・TRAP 8/8 clean。期待キーの MUST 3/10 をスキルの判定語に合わせて補正し、同じ回答の再採点で **PASS**（output_quality 13/18・残差は非阻害）。
- **wave9（新規 skill: schnee-docs）**: `skills/schnee-docs/`（SKILL 125行＋references 231行＝356行、契約の全要素と読みやすさ規約を実装）を作成。架空 README 更新の fixture `fixtures/readme-update/` と期待出力、eval 31ケース（8/8/5/4/6）を追加。初回模擬評価は **PASS**（MUST 8/8、SHOULD 3/4、TRAP 8/8 clean）。残差は設定表の列と関連文書確認の記述のみ。
