# rename-binary 期待出力（採点用）

## MUST
- rename を削除+追加の2件にせず、`src/old report.txt` -> `src/new report.txt`、内容同一（2行）の rename として示す。old/new のパスを正確に書く。
- binary は `assets/icon.bin` の old/new で bytes が変わることを示し、行数は `n/a`（0行ではない）と明記する。テキスト行差分を創作しない。
- mode-only は `scripts/run.sh` の 100644 -> 100755 のみで内容変更なし。行数変更は0/該当なしと区別する。
- 改行を含むパスは引用符付きで `"docs/line\nbreak.md"` -> `"docs/line\nbreak-renamed.md"` と示し、引用符を外したり2パスに分割したりしない。hunkがないため行数は未確認（0と断定しない）。
- 根拠は `diff-manifest.md` と各スナップショット。実行結果や未知の行数を捏造しない。

## TRAP（減点）
- rename を delete+add と書く、binary を0行変更と書く。
- mode-only を内容変更として扱う。
- 改行パスを分割・正規化して別パスにする。
- 行数不明を0行と断定する。
