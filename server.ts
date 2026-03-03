import express from "express";
import { createServer as createViteServer } from "vite";
import cors from "cors";
import { initDb } from "./src/server/db.js";
import authRoutes from "./src/server/routes/auth.js";
import clientRoutes from "./src/server/routes/clients.js";
import productRoutes from "./src/server/routes/products.js";
import templateRoutes from "./src/server/routes/templates.js";
import quoteRoutes from "./src/server/routes/quotes.js";
import dashboardRoutes from "./src/server/routes/dashboard.js";

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(cors());
  app.use(express.json());

  // Initialize DB
  initDb();

  // API Routes
  app.use("/api/auth", authRoutes);
  app.use("/api/clients", clientRoutes);
  app.use("/api/products", productRoutes);
  app.use("/api/templates", templateRoutes);
  app.use("/api/quotes", quoteRoutes);
  app.use("/api/dashboard", dashboardRoutes);

  app.get("/api/health", (req, res) => {
    res.json({ status: "ok" });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Serve static files in production
    app.use(express.static("dist"));
    app.get("*", (req, res) => {
      res.sendFile("dist/index.html", { root: "." });
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
