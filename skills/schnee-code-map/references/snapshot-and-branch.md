# 固定Snapshot・比較モード・全変更一覧（P0）

`schnee-code-map` の現状把握・branch/PR 差分で読む。比較の正本は Git の実測で、推測で件数や行番号を作らない。

## 1. Snapshot を固定する

```
S1: repo=<識別子> mode=<current|branch|endpoint|index|unstaged|worktree|range|PR>
    base=<ref>@<SHA> head=<ref>@<SHA> merge-base=<SHA>
    completeness=<tracked/untracked/shallow/submodule/binary等>
    capturedAt=<日時> scope=<対象パス>
```

- 最初に今日の作業状態と比較対象を記録する。SHA が取れない・浅い clone・detached HEAD・submodule 未取得は `completeness` に明記する。
- 仕様・コード・テスト・実行結果は別の根拠として扱う。コードだけ読めた状態を「テスト済み」「動作確認済み」と書かない。
- 実装状態（implemented / partial / not-found / unknown）と検証状態（passed / failed / not-run / unknown）を別の列で示す。`not-found` には探した範囲と方法を添える。

## 2. 比較モードを区別する

| モード | 比較するもの | 注意 |
|---|---|---|
| current | 今の作業ツリーと基準の把握 | 変更一覧は下のモードで明示する |
| branch | `merge-base(base, head)` → `head` の変更 | `base...head`。base 固有の変更を含めない |
| endpoint | `base` と `head` の状態差 | merge-base 基準の branch と混同しない |
| index | index と HEAD の差 | staged のみ。working tree は含めない |
| unstaged | index と作業ツリーの差 | tracked の未ステージのみ |
| worktree | HEAD と作業ツリーの差 | tracked に加え untracked を別一覧で示す |
| range | `base..head` の commit 集合 | diff とは別の単位。commit 数と変更ファイルを分ける |
| ahead/behind | `base...head` の左/右 commit 数 | 変更内容の差分ではない |
| PR | PR の base/head を SHA に固定した比較 | 表示上のおすすめ差分と endpoint を混同しない |

- 依頼が「branch の変更」なら branch を既定にし、base 固有の変更を混ぜない。「両端の状態差」と明示されたら endpoint を使う。
- 比較基準が曖昧で結果が変わるときだけ、選択肢付きで1問確認する。確認できないときは仮のモードを明記する。
- 履歴操作（fetch・checkout・reset）は行わない。merge-base が取れない・複数候補・浅い clone は `unknown` とし、無断で履歴を取りに行かない。

## 3. 全変更一覧を作る

PR・branch 全体の依頼では、詳細図を描く前に全変更ファイルを列挙する。設定・テスト・ドキュメントも省略しない。

| 列 | 内容 |
|---|---|
| 変更ID | C01, C02…（詳細のノードIDと混同しない） |
| 状態 | add / delete / modify / rename / copy / mode-only / binary |
| パス | old path → new path（rename/copy）。特殊文字はそのまま安全に示す |
| 行数 | add / del。バイナリ・mode-only は行数を捏造せず状態で示す |
| 何を / なぜ | 変更内容と根拠。Issue・PR・仕様・依頼が無ければ理由は未確認 |
| 動作・効果 | 静的 / 期待 / 実測を分ける。未検証を実測にしない |
| 詳細 | 図番号、または「未詳細化」「説明不能（binary等）」 |

- `requestedUnits` を変更ファイル数（必要なら変更行数）とし、`coveredUnits` と `excludedUnits` を対応させる。未詳細化は `excludedUnits` や `pendingIds` に残す。
- rename は old/new の両方を示し、mode-only は内容変更なし、binary は行解説不能として一覧に残す。untracked は worktree 一覧で別枠にする。
- numstat の add/del は実際の Git 出力と照合する。生成物・ロックファイル・大量差分で省略する場合は、省略理由と対象件数を明記する。

## 4. 変更前後の図と trace

- 同じ入力・同じ初期状態・同じ環境条件で Before / After を比べる。比較条件が変わる場合は、その差を別の要因として明記する。
- 変更前後で対応するノードは同じ ID・同じ粒度にする。追加は「追加」、削除は「削除」、変更は「変更」、維持は「維持」と文字でも示す。
- 変更された関数の呼び出し経路だけでなく、直接影響する呼び出し元・呼び出し先・テスト・設定を追う。未確認の影響は確認方法を添える。
- 意味の変化（境界値・分岐・戻り値・例外・副作用・契約）と、テスト未実行・CI 不明を分ける。差分の良否やマージ判断は schnee-review に委ねる。

## 5. 出力テンプレ

```
Snapshot S1: mode=branch base=main@abc1234 head=feature@def5678 merge-base=abc1234
Coverage CV1: requested=3 files / covered=3 / excluded=0 / pending=[]
| 変更ID | 状態 | パス | 行数 | 何を / なぜ | 動作・効果 | 詳細 |
| C01 | modify | src/a.ts | +4/-2 | ... / 推定 | 静的 | 図1 |
Before: C01-01 ... → C01-02 ...
After:  C01-01 ... → C01-02 ...
未確認: テスト未実行 / CI 不明（確認方法: ...）
```

## 6. 失敗時の扱い

| 状況 | 表示 |
|---|---|
| merge-base が一意に取れない・shallow | `unknown`、不足情報、安全な確認手順。無断 fetch はしない |
| パスに空白・改行・rename がある | NUL 区切りの Git 出力相当で扱い、推測で分割しない |
| binary・mode-only | 行解説は不能と明記し、ファイル一覧には残す |
| 出力上限に達した | `covered/total` と残り ID・次の取得範囲を示す |
| 仕様が読めない | 仕様は `unknown`。実装だけから意図を断定しない |
