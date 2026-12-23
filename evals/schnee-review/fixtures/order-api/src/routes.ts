import express from "express";
import { getOrder, importOrders, listOrders, reserveStock, summary, updateOrder } from "./orders";
import { downloadInvoice } from "./files";
import { notify } from "./webhook";

export const router = express.Router();

// 認証ミドルウェアが req.clientId を検証済みトークンから設定する。
router.get("/orders/:id", async (req, res) => {
  const order = await getOrder(req.params.id);
  if (!order) return res.status(404).json({ error: "not found" });
  res.json(order);
});

router.get("/orders", async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const pageSize = Number(req.query.pageSize ?? 20);
  res.json(await listOrders(req.clientId, page, pageSize));
});

router.patch("/orders/:id", async (req, res) => {
  const order = await updateOrder(req.params.id, req.body);
  res.json(order);
});

router.post("/orders/:id/reserve", async (req, res) => {
  await reserveStock(req.params.id);
  res.status(204).end();
});

router.get("/summary", async (req, res) => {
  res.json(await summary(req.clientId));
});

router.post("/orders/import", async (req, res) => {
  await importOrders(req.body);
  res.status(204).end();
});

router.get("/invoices/:file", async (req, res) => {
  const file = await downloadInvoice(req.params.file);
  res.type("pdf").send(file);
});

router.post("/webhook/test", async (req, res) => {
  res.json(await notify(req.body.url, { ping: true }));
});
