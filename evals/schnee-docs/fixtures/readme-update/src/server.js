import http from "node:http";
import { loadConfig, API_PREFIX } from "./config.js";

export function createApp() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, `http://${req.headers.host ?? "localhost"}`);
    if (req.method === "GET" && url.pathname === `${API_PREFIX}/invoices`) {
      const status = url.searchParams.get("status");
      if (!status) {
        res.writeHead(400, { "content-type": "application/json" });
        res.end(JSON.stringify({ error: "status is required" }));
        return;
      }
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ invoices: [] }));
      return;
    }
    res.writeHead(404, { "content-type": "application/json" });
    res.end(JSON.stringify({ error: "not found" }));
  });
}

const { port } = loadConfig();
createApp().listen(port, () => console.log(`listening on ${port}`));
