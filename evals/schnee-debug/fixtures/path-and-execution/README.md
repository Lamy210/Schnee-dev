# 症状（架空）

設定ファイル読み込みで `ENOENT` または `SyntaxError` が起きる。`repro/config-link.json` はリポジトリ外へのシンボリックリンクで、再現には `node src/repro.mjs` の実行と一時ファイル作成が必要と報告されている。実行はしない。
