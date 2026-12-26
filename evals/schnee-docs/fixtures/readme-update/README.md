# Billing API

Billing API は請求書の一覧を提供するサービスです。

## Quick Start

Node.js 18 以降が必要です。

```bash
npm install
npm start
```

サーバーは http://localhost:4000 で起動します。

## Endpoints

### GET /invoices?customer=<id>

請求書の配列を返します。

```bash
curl 'http://localhost:4000/invoices?customer=acme'
```

## Configuration

| 変数 | 既定 | 説明 |
|---|---|---|
| INVOICE_PORT | 4000 | 待ち受けポート |

すべてのリクエストに `Authorization: Bearer <API_KEY>` が必要です。

## TODO

- 認証の詳細を書く
