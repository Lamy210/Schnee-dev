# API（架空の設計メモ）

- リクエスト body を受け取り、`amount = Number(body.amount)` で数値へ変換する。
- `validateExpense({ amount, currency })` を呼び、成功したらリポジトリの `insert` へ渡す。
- 結果をレスポンスとして返す。実行コードやログはこのfixtureにない。
