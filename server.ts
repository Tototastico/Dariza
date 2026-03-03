import { createServer as createViteServer } from "vite";
import express from "express";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // In development, use Vite middleware
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    // Serve static files in production
    app.use(express.static("dist"));
    app.get("*", (_req, res) => {
      res.sendFile("dist/index.html", { root: "." });
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Dariza server running on http://localhost:${PORT}`);
  });
}

startServer();
