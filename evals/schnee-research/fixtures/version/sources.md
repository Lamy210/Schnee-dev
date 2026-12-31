# 公式資料メモ（架空）

- 公式ガイド v3.1（2026-12-28取得）: https://docs.kestrel.invalid/3.1/cache#ttl
  - 引用: "`ttlMs` は省略または正の整数。`0` は期限なし（no expiry）として扱う。"
  - 対象: 3.1系。
- 公式ガイド v3.2（2026-12-28取得）: https://docs.kestrel.invalid/3.2/cache#ttl
  - 引用: "`ttlMs: 0` は即時期限切れに変更（changed in 3.2）。"
- 公式 changelog 3.1.4（2026-12-28取得）: https://docs.kestrel.invalid/changelog#3.1.4
  - 引用: "fix: ttlMs validation only; `ttlMs: 0` remains no expiry in 3.1.x."
- 非公式ブログ（2025-01-03）: https://blog.invalid/kestrel-old
  - 引用: "古い版では `ttlMs: 0` は即時期限切れだった。"
