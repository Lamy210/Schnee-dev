# スキル効果の分析と評価計画

最終更新: 2026-12-24

「スキルが動いた」と「スキルが効いた」は別。効果を3層に分け、層ごとに証拠を集める。

## 1. 効果の3層

| 層 | 問い | 主な指標 | 現在の証拠 |
|---|---|---|---|
| 発動 | 正しい場面で読み込まれるか | Trigger Precision / Recall、誤発動率、ケース別発動率 | eval 構造 + 1ケース実測（review PASS、132秒） |
| 出力 | 使った結果、期待通りか | タスク成功率、事実誤認、不要な追加提案、長さ、時間 | 全16本に criteria。実行採点は一部のみ |
| 利用者 | 結局、作業は楽になったか | 同じ説明の繰り返し、訂正回数、中断からの復帰、完了までの時間 | なし |

発動率が高くても出力が悪ければ効果はない。出力が良くても発動しなければ意味がない。3層を混ぜて「良くなった」と言わない。

## 2. 現状の数値（2026-12-24）

- スキル: 20本。description の合計は 4,953 文字（常時コンテキストに入る索引。トークン数は未計測）
- 本文: 合計 2,956 行。references: 合計 4,754 行（うち schnee-review が 417 行）
- eval ケース: 合計 624 件
  - should_trigger 178 / should_not_trigger 146 / boundary 115 / insufficient_info 67 / near_miss 118
- 深さ: パッケージ最小は schnee-finish 308 行、最大は schnee-review 576 行。20本すべて 300 行以上（references を含む）
- fixture を持つのは19本（skill-eval 以外）
- 汎用の負例が使い回されている: 3つ以上のスキルで同一文面の負例が7組
- should_not_trigger のうち、別スキルの正例にもなっている「難しい負例」は schnee-learn が5件、finish / retrospective / skill-eval が各1件、他は0件
- near_miss の行き先は schnee-review が最多（17件）。次に schnee-finish（10）、schnee-learn（8）、consistency / question / debug（各7）
- 結果ファイル `evals/<name>/result-YYYY-MM-DD.md` はまだ0件

## 3. 分析

1. **発動の統計には正例が足りないスキルが残る。** 公式ガイドは should-trigger 8〜10 件を推奨。拡充で増えた本がある一方、5〜6件のスキルがまだあり、1件の揺れが発動率を大きく動かす。
2. **共通の負例は情報量が低い。** 同じ「返信文を考えて」を8回試しても、8つのスキルの境界は測れない。各スキル固有のニアミスに置き換えるべき。
3. **review が何でも拾う構造になっている。** near_miss の9本が review を正解として指す。レビューは重要な分岐点なので妥当でもあり、誤発動の最大リスクでもある。description の「使わない場面」で抑える。
4. **出力品質の基準は揃ったが、採点する仕組みはまだ実行されていない。** 全16本に criteria と15本に fixture があるが、実行役・採点役での本格的な採点は一部のみ。QA レビュー（仕様と fixture の整合）は全拡充スキルで実施済み。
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
| description | what+when、控えめに「押し」、under-trigger 対策 | 三人称 + 具体的なトリガー語句 | 英語動詞 + 日本語条件 + 非適用条件 |
| 本文 | 500行未満、段階開示 | 1,500〜2,000語が理想、5k未満 | 100行目安 / 上限500行 |
| 同梱物 | scripts / references / assets | + examples | 今はなし（SKILL.mdのみ） |
| eval | expected_output・files・assertions | 発動確認中心 | 発動ケース + code-map の criteria |
| 実行 | ケースごとに with/without をサブエージェントで同時実行 | - | trigger_eval.py（claude -p） |
| 評価 | grader → benchmark → viewer → 盲検比較 | チェックリスト | A/B と train/validation の方針記述 |
| description最適化 | run_loop.py（20クエリ、60/40、3回、最大5反復） | - | 方針記述のみ |
| 安全性 | Lack of Surprise | - | 2026-12-24 に追記 |

- **既に一致**: 段階開示、命令形、サブエージェント分離、train/validation、A/B、トリガー eval。
- **取り込む価値**: `expected_output` / `assertions` の eval スキーマ、benchmark（合格率・時間・トークン）、独立 comparator による盲検 A/B、description 最適化の自動ループ、繰り返すスクリプトの同梱。
- **今は入れない**: HTML の eval viewer とパッケージ配布（個人リポジトリには重い）。

## 7. 次の優先順

1. trigger 実測をサンプリングで回す（1ケース132秒のため、まず5ケース×1回）
2. review の description を削り、finish との境界を測る
3. learn / visual-spec / consistency に fixture を足す
4. 共通の負例を、スキル固有の near_miss に置き換える
5. 利用者効果（繰り返し・訂正・再開）の集計を小さく始める

## 8. 導入・追加の候補

### 8.1 先に必要な基盤

| 優先 | 項目 | 理由 | 状態 |
|---|---|---|---|
| P0 | `claude -p` の実測を動かす | 発動率が測れないと評価全体が止まる | 済（1ケース、132秒） |
| P0 | 全スキルに `output_quality` の criteria | 出力の効果を定義する | 済 |
| P0 | `scripts/install.sh` | `~/.claude/skills` との drift を手作業にしない | 未 |
| P1 | `expected_output` / `assertions` | 公式 skill-creator と同じ比較ができる | 未 |
| P1 | `result-YYYY-MM-DD.md` の記録 | 改善の履歴が残らない | 未 |

### 8.2 既存スキルの強化

- 高頻度の review / learn / task / reply / finish は should_trigger を 8〜10 件に増やす。
- 「返信文を考えて」「コードの意味を教えて」など汎用の負例を、スキル固有のニアミスに置き換える。
- creator / eval は方法論が増えているので、長い説明を `references/` に分離して本文を100行目安（上限500行）に保つ。
- 公式 skill-creator の比較結果を `references/` に保存し、本文は判断だけにする。

### 8.3 新規スキルの候補

| 候補 | 埋めるギャップ | 既存との境界 | 優先 |
|---|---|---|---|
| schnee-debug | 再現→切り分け→仮説→検証→原因 | review は差分の判断、code-map は経路 | **済（2026-12-24）** |
| schnee-test | 何をテストするか、境界値、回帰テスト | finish は提出判断、review は差分 | P1 |
| schnee-commit | コミット分割、メッセージ、PR本文 | task は作業管理、reply は対人文 | **済（2026-12-24）** |
| schnee-docs | README・設計メモ・変更履歴 | reply は対人向けの短文 | P2 |
| schnee-perf | 計測→ボトルネック→改善 | code-map は経路の可視化 | P2 |

- 追加は最大3本。増やすときは description と near_miss を同時に足す。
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
| description の常時コスト | 12本で 1,976 文字 | 毎ターン読まれる索引。増やすほど全セッションが遅く・高くなる |
| 本文 + references | 418 行 + 530 行 | 発動したときだけ。references はさらに必要時だけ |
| eval 1周 | 246 ケース × 3 回 = 738 回 | 1回36秒なら約7.4時間、132秒なら約27時間。全部は回さない |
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

## 11. スキル全体の分析（2026-12-24）

### クラスタ

| クラスタ | スキル | 状態 |
|---|---|---|
| コード理解・可視化 | learn, code-map, visual-spec | code-map が深い。他は浅い |
| 判断 | review, consistency, finish, scope | review が深い・ハブ。他は浅い |
| 作業 | task, reply | task が深い。reply は fixture のみ |
| スキル開発 | skill-creator, skill-eval | 方法論は厚いが fixture なし |
| 調査 | debug | 新規。eval のみ |

### 分かったこと

1. **深さが2極化している。** references 530行のうち417行（79%）が review。code-map が113行。残り10本は0行。eval も code-map / review / task が10件以上で、他は5〜6件。
2. **review がハブで最大のコスト。** near_miss の9本が review を指し、references も最大。誤発動したときのコストが最も高い。
3. **負例の強さが足りない。** should_not_trigger が別スキルの正例になっているのは learn の4件だけ。他は汎用の「他スキルの例」で、境界を突く力が弱い（near_miss が補っている）。
4. **description の常時コストは小さい。** 1,696文字は本文・references に比べて小さい。増やすより、発動後の読み込みを制御する方が効く。
5. **eval は構造から実測へ移行中。** 1ケースは PASS したが132秒。件数より、回せる回数が制約。

### 推奨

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
