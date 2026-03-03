import express from "express";
import { getDb } from "../db.js";
import { authenticate, requireRole } from "./auth.js";
import * as math from "mathjs";

const router = express.Router();

router.use(authenticate);

router.get("/", (req, res) => {
  const db = getDb();
  const quotes = db.prepare(`
    SELECT q.*, c.name as client_name 
    FROM quotes q 
    JOIN clients c ON q.client_id = c.id 
    ORDER BY q.created_at DESC
  `).all();
  res.json(quotes);
});

router.get("/:id", (req, res) => {
  const db = getDb();
  const quote = db.prepare(`
    SELECT q.*, c.name as client_name, c.address as client_address, c.contact as client_contact 
    FROM quotes q 
    JOIN clients c ON q.client_id = c.id 
    WHERE q.id = ?
  `).get(req.params.id) as any;
  if (!quote) return res.status(404).json({ error: "Not found" });

  const items = db.prepare(`
    SELECT qi.*, p.name as product_name, p.unit 
    FROM quote_items qi 
    JOIN products p ON qi.product_id = p.id 
    WHERE qi.quote_id = ?
  `).all(req.params.id);

  const labor = db.prepare("SELECT * FROM quote_labor WHERE quote_id = ?").all(req.params.id);

  res.json({ ...quote, items, labor });
});

router.post("/calculate", (req, res) => {
  const { templateId, inputs, options } = req.body;
  const db = getDb();
  
  const template = db.prepare("SELECT * FROM work_templates WHERE id = ?").get(templateId) as any;
  if (!template) return res.status(404).json({ error: "Template not found" });

  const items = db.prepare(`
    SELECT ti.*, p.name as product_name, p.unit, p.current_price 
    FROM template_items ti 
    JOIN products p ON ti.product_id = p.id 
    WHERE ti.template_id = ?
  `).all(templateId) as any[];

  const laborRules = db.prepare("SELECT * FROM template_labor_rules WHERE template_id = ?").all(templateId) as any[];
  const laborRates = db.prepare("SELECT * FROM labor_rates").all() as any[];

  // Prepare scope for mathjs
  const scope = { ...inputs, ...options };

  const calculatedItems = items.map(item => {
    try {
      let qty = math.evaluate(item.formula, scope);
      qty = qty * item.waste_factor;
      if (item.rounding_rule === 'ceil') qty = Math.ceil(qty);
      else if (item.rounding_rule === 'floor') qty = Math.floor(qty);
      else if (item.rounding_rule === 'round') qty = Math.round(qty);
      
      return {
        product_id: item.product_id,
        product_name: item.product_name,
        unit: item.unit,
        unit_cost: item.current_price,
        calculated_qty: qty,
        adjusted_qty: qty,
        total_cost: qty * item.current_price
      };
    } catch (e) {
      console.error("Formula error", item.formula, e);
      return null;
    }
  }).filter(Boolean);

  const calculatedLabor = laborRules.map(rule => {
    try {
      const hours = math.evaluate(rule.formula_hours, scope);
      const rate = laborRates.find(r => r.role_name === rule.role_name)?.rate_per_hour || 0;
      return {
        role_name: rule.role_name,
        calculated_hours: hours,
        adjusted_hours: hours,
        hourly_rate: rate,
        total_cost: hours * rate
      };
    } catch (e) {
      console.error("Formula error", rule.formula_hours, e);
      return null;
    }
  }).filter(Boolean);

  const settings = JSON.parse(template.settings);
  const materialsCost = calculatedItems.reduce((sum, item: any) => sum + item.total_cost, 0);
  const laborCost = calculatedLabor.reduce((sum, item: any) => sum + item.total_cost, 0);
  const extrasCost = (materialsCost + laborCost) * (settings.extras / 100);
  const totalCost = materialsCost + laborCost + extrasCost;
  const marginCost = totalCost * (settings.margin / 100);
  const finalPrice = totalCost + marginCost;

  res.json({
    items: calculatedItems,
    labor: calculatedLabor,
    summary: {
      materialsCost,
      laborCost,
      extrasCost,
      totalCost,
      marginCost,
      finalPrice,
      margin_pct: settings.margin,
      extras_pct: settings.extras
    }
  });
});

router.post("/", (req, res) => {
  const { client_id, project_name, project_address, notes, internal_notes, extras_pct, freight_cost, margin_pct, total_cost, final_price, items, labor } = req.body;
  const db = getDb();
  
  const insertQuote = db.prepare(`
    INSERT INTO quotes (client_id, project_name, project_address, notes, internal_notes, extras_pct, freight_cost, margin_pct, total_cost, final_price)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  
  const insertItem = db.prepare(`
    INSERT INTO quote_items (quote_id, product_id, calculated_qty, adjusted_qty, unit_cost, is_override)
    VALUES (?, ?, ?, ?, ?, ?)
  `);

  const insertLabor = db.prepare(`
    INSERT INTO quote_labor (quote_id, role_name, calculated_hours, adjusted_hours, hourly_rate)
    VALUES (?, ?, ?, ?, ?)
  `);

  const insertHistory = db.prepare(`
    INSERT INTO quote_history (quote_id, user_id, action, changes)
    VALUES (?, ?, ?, ?)
  `);

  db.transaction(() => {
    const info = insertQuote.run(client_id, project_name, project_address, notes, internal_notes, extras_pct, freight_cost, margin_pct, total_cost, final_price);
    const quoteId = info.lastInsertRowid;

    for (const item of items) {
      insertItem.run(quoteId, item.product_id, item.calculated_qty, item.adjusted_qty, item.unit_cost, item.is_override ? 1 : 0);
    }

    for (const l of labor) {
      insertLabor.run(quoteId, l.role_name, l.calculated_hours, l.adjusted_hours, l.hourly_rate);
    }

    insertHistory.run(quoteId, (req as any).user.id, 'created', JSON.stringify({ action: 'created' }));
  })();

  res.json({ success: true });
});

router.put("/:id", (req, res) => {
  const { client_id, project_name, project_address, notes, internal_notes, extras_pct, freight_cost, margin_pct, total_cost, final_price, items, labor } = req.body;
  const db = getDb();
  
  const currentQuote = db.prepare("SELECT * FROM quotes WHERE id = ?").get(req.params.id) as any;
  if (!currentQuote) return res.status(404).json({ error: "Not found" });

  // If quote is already sent or beyond, create a new version instead of overwriting
  const isLocked = ['enviado', 'visto', 'aceptado', 'rechazado', 'expirado', 'en producción', 'finalizado'].includes(currentQuote.status);

  db.transaction(() => {
    let targetQuoteId = req.params.id;

    if (isLocked) {
      // Create new version
      const insertQuote = db.prepare(`
        INSERT INTO quotes (client_id, project_name, project_address, notes, internal_notes, extras_pct, freight_cost, margin_pct, total_cost, final_price, version, parent_quote_id, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'borrador')
      `);
      const info = insertQuote.run(client_id, project_name, project_address, notes, internal_notes, extras_pct, freight_cost, margin_pct, total_cost, final_price, currentQuote.version + 1, currentQuote.id);
      targetQuoteId = info.lastInsertRowid.toString();

      db.prepare(`INSERT INTO quote_history (quote_id, user_id, action, changes) VALUES (?, ?, ?, ?)`).run(targetQuoteId, (req as any).user.id, 'new_version', JSON.stringify({ from_version: currentQuote.version, from_id: currentQuote.id }));
    } else {
      // Update existing
      db.prepare(`
        UPDATE quotes SET 
          client_id = ?, project_name = ?, project_address = ?, notes = ?, internal_notes = ?, 
          extras_pct = ?, freight_cost = ?, margin_pct = ?, total_cost = ?, final_price = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ?
      `).run(client_id, project_name, project_address, notes, internal_notes, extras_pct, freight_cost, margin_pct, total_cost, final_price, targetQuoteId);

      // Delete old items and labor
      db.prepare("DELETE FROM quote_items WHERE quote_id = ?").run(targetQuoteId);
      db.prepare("DELETE FROM quote_labor WHERE quote_id = ?").run(targetQuoteId);

      db.prepare(`INSERT INTO quote_history (quote_id, user_id, action, changes) VALUES (?, ?, ?, ?)`).run(targetQuoteId, (req as any).user.id, 'updated', JSON.stringify({ action: 'updated' }));
    }

    // Insert items and labor for the targetQuoteId
    const insertItem = db.prepare(`
      INSERT INTO quote_items (quote_id, product_id, calculated_qty, adjusted_qty, unit_cost, is_override)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    for (const item of items) {
      insertItem.run(targetQuoteId, item.product_id, item.calculated_qty, item.adjusted_qty, item.unit_cost, item.is_override ? 1 : 0);
    }

    const insertLabor = db.prepare(`
      INSERT INTO quote_labor (quote_id, role_name, calculated_hours, adjusted_hours, hourly_rate)
      VALUES (?, ?, ?, ?, ?)
    `);
    for (const l of labor) {
      insertLabor.run(targetQuoteId, l.role_name, l.calculated_hours, l.adjusted_hours, l.hourly_rate);
    }
  })();

  res.json({ success: true });
});

router.put("/:id/status", (req, res) => {
  const { status } = req.body;
  const db = getDb();
  db.prepare("UPDATE quotes SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").run(status, req.params.id);
  db.prepare("INSERT INTO quote_history (quote_id, user_id, action, changes) VALUES (?, ?, ?, ?)").run(req.params.id, (req as any).user.id, 'status_change', JSON.stringify({ status }));
  res.json({ success: true });
});

export default router;
