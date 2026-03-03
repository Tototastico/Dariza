import express from "express";
import { getDb } from "../db.js";
import { authenticate } from "./auth.js";

const router = express.Router();

router.use(authenticate);

router.get("/", (req, res) => {
  const db = getDb();
  
  const stats = db.prepare(`
    SELECT 
      COUNT(*) as total_quotes,
      SUM(CASE WHEN status = 'aceptado' THEN 1 ELSE 0 END) as accepted_quotes,
      SUM(CASE WHEN status = 'rechazado' THEN 1 ELSE 0 END) as rejected_quotes,
      SUM(CASE WHEN status = 'enviado' THEN 1 ELSE 0 END) as sent_quotes,
      SUM(CASE WHEN status = 'borrador' THEN 1 ELSE 0 END) as draft_quotes
    FROM quotes
  `).get() as any;

  const recentQuotes = db.prepare(`
    SELECT q.*, c.name as client_name 
    FROM quotes q 
    JOIN clients c ON q.client_id = c.id 
    ORDER BY q.created_at DESC 
    LIMIT 5
  `).all();

  res.json({
    stats,
    recentQuotes
  });
});

export default router;
