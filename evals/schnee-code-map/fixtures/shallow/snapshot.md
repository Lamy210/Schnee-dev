# snapshot（架空・読み取り専用）

- `git rev-parse --is-shallow-repository` -> `true`
- `git merge-base --all base head` -> exit 1、出力なし
- refs: base=`a111111`、head=`b222222`
- remote `origin` は存在するが、fetch は実行していない。
- 作業ツリーには base 固有の未コミット変更があるが、比較には含めない。
