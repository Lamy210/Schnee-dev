import express from "express";
import { searchItems } from "./search";

export const router = express.Router();

// 認証ミドルウェアが req.clientId を検証済みトークンから設定する。
router.get("/items", async (req, res) => {
  const page = Number(req.query.page ?? 1);
  const q = String(req.query.q ?? "");
  res.json(await searchItems(req.clientId, q, page));
});
