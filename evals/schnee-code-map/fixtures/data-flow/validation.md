# 検証（架空）

- `amount` は `0 < amount <= 5000` の数値、`currency` は英大文字3文字。
- 検証は正規化した `{ amount, currency }` を返す。
- 金額セント変換 `amount_cents = Math.round(amount * 100)` は保存側で行う。
