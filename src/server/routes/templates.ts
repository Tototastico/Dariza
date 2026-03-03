import express from "express";
import { getDb } from "../db.js";
import { authenticate, requireRole } from "./auth.js";

const router = express.Router();

router.use(authenticate);

router.get("/", (req, res) => {
  const db = getDb();
  const templates = db.prepare("SELECT * FROM work_templates ORDER BY name").all();
  res.json(templates.map((t: any) => ({
    ...t,
    inputs_schema: JSON.parse(t.inputs_schema),
    options_schema: JSON.parse(t.options_schema),
    settings: JSON.parse(t.settings)
  })));
});

router.get("/:id", (req, res) => {
  const db = getDb();
  const template = db.prepare("SELECT * FROM work_templates WHERE id = ?").get(req.params.id) as any;
  if (!template) return res.status(404).json({ error: "Not found" });

  const items = db.prepare(`
    SELECT ti.*, p.name as product_name, p.unit, p.current_price 
    FROM template_items ti 
    JOIN products p ON ti.product_id = p.id 
    WHERE ti.template_id = ?
  `).all(req.params.id);

  const labor = db.prepare("SELECT * FROM template_labor_rules WHERE template_id = ?").all(req.params.id);

  res.json({
    ...template,
    inputs_schema: JSON.parse(template.inputs_schema),
    options_schema: JSON.parse(template.options_schema),
    settings: JSON.parse(template.settings),
    items,
    labor
  });
});

export default router;
