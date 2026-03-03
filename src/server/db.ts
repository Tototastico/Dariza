import Database from "better-sqlite3";
import fs from "fs";
import path from "path";
import bcrypt from "bcryptjs";

const DB_PATH = path.join(process.cwd(), "herreria.db");

let db: Database.Database;

export function getDb() {
  if (!db) {
    db = new Database(DB_PATH);
    db.pragma("journal_mode = WAL");
  }
  return db;
}

export function initDb() {
  const db = getDb();

  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL -- 'admin', 'oficina', 'tecnico'
    );

    CREATE TABLE IF NOT EXISTS clients (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      contact TEXT,
      cuit TEXT,
      address TEXT,
      notes TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS products (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      sku TEXT,
      unit TEXT NOT NULL,
      category TEXT,
      specification TEXT,
      standard_length REAL,
      weight_per_meter REAL,
      extra_cut_cost REAL DEFAULT 0,
      current_price REAL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS suppliers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS product_prices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      product_id INTEGER NOT NULL,
      supplier_id INTEGER,
      price REAL NOT NULL,
      currency TEXT DEFAULT 'ARS',
      valid_from DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(product_id) REFERENCES products(id),
      FOREIGN KEY(supplier_id) REFERENCES suppliers(id)
    );

    CREATE TABLE IF NOT EXISTS work_templates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      category TEXT,
      inputs_schema TEXT NOT NULL, -- JSON
      options_schema TEXT NOT NULL, -- JSON
      settings TEXT NOT NULL, -- JSON (margin, extras, etc)
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    CREATE TABLE IF NOT EXISTS template_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      template_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      formula TEXT NOT NULL,
      waste_factor REAL DEFAULT 1.0,
      rounding_rule TEXT DEFAULT 'none',
      FOREIGN KEY(template_id) REFERENCES work_templates(id),
      FOREIGN KEY(product_id) REFERENCES products(id)
    );

    CREATE TABLE IF NOT EXISTS labor_rates (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role_name TEXT NOT NULL UNIQUE,
      rate_per_hour REAL NOT NULL,
      rate_per_day REAL NOT NULL
    );

    CREATE TABLE IF NOT EXISTS template_labor_rules (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      template_id INTEGER NOT NULL,
      role_name TEXT NOT NULL,
      formula_hours TEXT NOT NULL,
      FOREIGN KEY(template_id) REFERENCES work_templates(id)
    );

    CREATE TABLE IF NOT EXISTS quotes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      client_id INTEGER NOT NULL,
      project_name TEXT NOT NULL,
      project_address TEXT,
      status TEXT DEFAULT 'borrador', -- borrador, enviado, aceptado, rechazado, vencido
      notes TEXT,
      internal_notes TEXT,
      extras_pct REAL DEFAULT 10,
      freight_cost REAL DEFAULT 0,
      margin_pct REAL DEFAULT 30,
      total_cost REAL DEFAULT 0,
      final_price REAL DEFAULT 0,
      version INTEGER DEFAULT 1,
      parent_quote_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(client_id) REFERENCES clients(id)
    );

    CREATE TABLE IF NOT EXISTS quote_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quote_id INTEGER NOT NULL,
      product_id INTEGER NOT NULL,
      calculated_qty REAL NOT NULL,
      adjusted_qty REAL NOT NULL,
      unit_cost REAL NOT NULL,
      is_override INTEGER DEFAULT 0,
      FOREIGN KEY(quote_id) REFERENCES quotes(id),
      FOREIGN KEY(product_id) REFERENCES products(id)
    );

    CREATE TABLE IF NOT EXISTS quote_labor (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quote_id INTEGER NOT NULL,
      role_name TEXT NOT NULL,
      calculated_hours REAL NOT NULL,
      adjusted_hours REAL NOT NULL,
      hourly_rate REAL NOT NULL,
      FOREIGN KEY(quote_id) REFERENCES quotes(id)
    );

    CREATE TABLE IF NOT EXISTS quote_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quote_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      action TEXT NOT NULL,
      changes TEXT, -- JSON
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY(quote_id) REFERENCES quotes(id),
      FOREIGN KEY(user_id) REFERENCES users(id)
    );
  `);

  // Seed default admin user if no users exist
  const userCount = db.prepare("SELECT COUNT(*) as count FROM users").get() as { count: number };
  if (userCount.count === 0) {
    const hash = bcrypt.hashSync("admin123", 10);
    db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)").run("Admin", "admin@herreria.com", hash, "admin");
    db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)").run("Oficina", "oficina@herreria.com", hash, "oficina");
    db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)").run("Tecnico", "tecnico@herreria.com", hash, "tecnico");
    
    seedData(db);
  }
}

function seedData(db: Database.Database) {
  // Labor rates
  db.prepare("INSERT INTO labor_rates (role_name, rate_per_hour, rate_per_day) VALUES (?, ?, ?)").run("Oficial", 5000, 40000);
  db.prepare("INSERT INTO labor_rates (role_name, rate_per_hour, rate_per_day) VALUES (?, ?, ?)").run("Ayudante", 3000, 24000);

  // Products
  const insertProduct = db.prepare("INSERT INTO products (name, unit, category, current_price) VALUES (?, ?, ?, ?)");
  const p1 = insertProduct.run("Caño Estructural 40x40x1.6 (6m)", "barra", "Caños", 25000).lastInsertRowid;
  const p2 = insertProduct.run("Hierro Redondo Liso 12mm (6m)", "barra", "Hierros", 15000).lastInsertRowid;
  const p3 = insertProduct.run("Planchuela 1 1/4 x 3/16 (6m)", "barra", "Planchuelas", 18000).lastInsertRowid;
  const p4 = insertProduct.run("Electrodo 6013 2.5mm", "kg", "Insumos", 8000).lastInsertRowid;
  const p5 = insertProduct.run("Disco de Corte 115mm", "un", "Insumos", 2500).lastInsertRowid;
  const p6 = insertProduct.run("Pintura Antióxido Negro", "lt", "Pintura", 12000).lastInsertRowid;
  const p7 = insertProduct.run("Bisagra Munición 100mm", "un", "Herrajes", 3500).lastInsertRowid;
  const p8 = insertProduct.run("Cerradura de Seguridad", "un", "Herrajes", 45000).lastInsertRowid;

  // Templates
  const insertTemplate = db.prepare("INSERT INTO work_templates (name, description, category, inputs_schema, options_schema, settings) VALUES (?, ?, ?, ?, ?, ?)");
  const insertTemplateItem = db.prepare("INSERT INTO template_items (template_id, product_id, formula, waste_factor, rounding_rule) VALUES (?, ?, ?, ?, ?)");
  const insertLaborRule = db.prepare("INSERT INTO template_labor_rules (template_id, role_name, formula_hours) VALUES (?, ?, ?)");

  // 1. Reja
  const t1 = insertTemplate.run(
    "Reja Clásica", "Reja de caño estructural y hierro redondo", "Rejas",
    JSON.stringify([{name: "ancho", type: "number", label: "Ancho (m)"}, {name: "alto", type: "number", label: "Alto (m)"}, {name: "separacion", type: "number", label: "Separación barrotes (m)", default: 0.12}]),
    JSON.stringify([{name: "pintura", type: "boolean", label: "Lleva pintura", default: true}]),
    JSON.stringify({margin: 30, extras: 10})
  ).lastInsertRowid;
  
  // Marco: 2 * (ancho + alto) / 6 -> barras de 6m
  insertTemplateItem.run(t1, p1, "2 * (ancho + alto) / 6", 1.1, "ceil");
  // Barrotes: (ancho / separacion) * alto / 6
  insertTemplateItem.run(t1, p2, "(ancho / separacion) * alto / 6", 1.1, "ceil");
  // Electrodos: (ancho * alto) * 0.2
  insertTemplateItem.run(t1, p4, "(ancho * alto) * 0.2", 1.0, "none");
  // Discos: (ancho * alto) * 0.5
  insertTemplateItem.run(t1, p5, "(ancho * alto) * 0.5", 1.0, "ceil");
  // Pintura: (ancho * alto) * 0.3 * (pintura ? 1 : 0)
  insertTemplateItem.run(t1, p6, "(ancho * alto) * 0.3 * (pintura ? 1 : 0)", 1.0, "ceil");
  
  insertLaborRule.run(t1, "Oficial", "ancho * alto * 2"); // 2 horas por m2
  insertLaborRule.run(t1, "Ayudante", "ancho * alto * 2");

  // Add more seeds later if needed...
}
