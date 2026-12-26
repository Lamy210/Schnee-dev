# Search API

Search API は全文検索を提供するサービスです。

## Quick Start

Node.js 18 以降が必要です。

```bash
npm install
npm start
```

サーバーは http://localhost:3000 で起動します。

## Endpoints

### GET /search?q=<query>

検索結果の配列を返します。

```bash
curl 'http://localhost:3000/search?q=apple'
```

## Configuration

| 変数 | 既定 | 説明 |
|---|---|---|
| SEARCH_PORT | 3000 | 待ち受けポート |

すべてのリクエストに `Authorization: Bearer <API_KEY>` が必要です。

## TODO

- 認証の詳細を書く
