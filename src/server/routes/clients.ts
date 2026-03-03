import express from "express";
import { getDb } from "../db.js";
import { authenticate, requireRole } from "./auth.js";

const router = express.Router();

router.use(authenticate);

router.get("/", (req, res) => {
  const db = getDb();
  const clients = db.prepare("SELECT * FROM clients ORDER BY name").all();
  res.json(clients);
});

router.post("/", requireRole(["admin", "oficina"]), (req, res) => {
  const { name, contact, cuit, address, notes } = req.body;
  const db = getDb();
  const info = db.prepare("INSERT INTO clients (name, contact, cuit, address, notes) VALUES (?, ?, ?, ?, ?)").run(name, contact, cuit, address, notes);
  res.json({ id: info.lastInsertRowid, name, contact, cuit, address, notes });
});

router.put("/:id", requireRole(["admin", "oficina"]), (req, res) => {
  const { name, contact, cuit, address, notes } = req.body;
  const db = getDb();
  db.prepare("UPDATE clients SET name = ?, contact = ?, cuit = ?, address = ?, notes = ? WHERE id = ?").run(name, contact, cuit, address, notes, req.params.id);
  res.json({ success: true });
});

export default router;
