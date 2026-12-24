# 架空リポジトリの規約（fixture・採点用）

- 通信・API 呼び出しを包む関数は、失敗を例外にせず `Result<T>` で返す（必須。`types.ts:2` の型を使う）。
- ファイル名は kebab-case（必須。`eslint.config.js` の `unicorn/filename-case` で強制）。
- 関数名の動詞・接尾辞（`fetch` / `Data` など）は規約で定めない。既存コードに合わせるかは任意。
