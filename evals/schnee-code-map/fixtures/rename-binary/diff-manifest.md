# diff metadata（架空。実際のgit出力の写しではない）

- rename: `src/old report.txt` -> `src/new report.txt`（100%、text、old/new 2行、内容同一）。
- binary: `assets/icon.bin`（old 5 bytes / new 5 bytes、binary、bytes changed、line counts n/a）。
- mode-only: `scripts/run.sh`（100644 -> 100755、内容同一、old/new 0行、content diffなし）。
- 改行を含むパス: `"docs/line\nbreak.md"` -> `"docs/line\nbreak-renamed.md"`（rename、text、hunkなしのため行数は未確認）。
