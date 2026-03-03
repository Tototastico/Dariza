import express from "express";
import { getDb } from "../db.js";
import { authenticate, requireRole } from "./auth.js";

const router = express.Router();

router.use(authenticate);

router.get("/", (req, res) => {
  const db = getDb();
  const products = db.prepare("SELECT * FROM products ORDER BY name").all();
  res.json(products);
});

router.post("/", requireRole(["admin", "oficina"]), (req, res) => {
  const { name, sku, unit, category, specification, standard_length, weight_per_meter, extra_cut_cost, current_price } = req.body;
  const db = getDb();
  const info = db.prepare("INSERT INTO products (name, sku, unit, category, specification, standard_length, weight_per_meter, extra_cut_cost, current_price) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)").run(name, sku, unit, category, specification, standard_length, weight_per_meter, extra_cut_cost, current_price);
  res.json({ id: info.lastInsertRowid, ...req.body });
});

router.put("/:id", requireRole(["admin", "oficina"]), (req, res) => {
  const { name, sku, unit, category, specification, standard_length, weight_per_meter, extra_cut_cost, current_price } = req.body;
  const db = getDb();
  db.prepare("UPDATE products SET name = ?, sku = ?, unit = ?, category = ?, specification = ?, standard_length = ?, weight_per_meter = ?, extra_cut_cost = ?, current_price = ? WHERE id = ?").run(name, sku, unit, category, specification, standard_length, weight_per_meter, extra_cut_cost, current_price, req.params.id);
  res.json({ success: true });
});

export default router;
