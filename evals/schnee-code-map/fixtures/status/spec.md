# 仕様メモ: 通知テンプレート保存（架空）

- `POST /notifications/templates` は `name`（1〜40文字）と `body`（1文字以上）を受け付ける。
- 認可: `editor` ロールだけが作成できる。
- 保存先: `templates` テーブル。`createdAt` は ISO 8601 文字列。
