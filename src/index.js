const express = require("express");
const app = express();

// CORS — allows dashboard.html opened from file:// to call the API
app.use((req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

// Parse JSON bodies
app.use(express.json());

// Handle invalid JSON
app.use((err, req, res, next) => {
  if (err.type === "entity.parse.failed") {
    return res.status(400).json({
      error: "Bad Request",
      message: "Invalid JSON in request body",
    });
  }
  next(err);
});

// ── Routes ──────────────────────────────────────────────────────────────────
const rateLimiterRoutes = require("./routes/rateLimiter");
const productRoutes = require("./routes/products");

// Part 1: Rate-limited API
app.use("/", rateLimiterRoutes);

// Part 2: Product Catalog
app.use("/products", productRoutes);

// ── Health check ─────────────────────────────────────────────────────────────
app.get("/health", (req, res) => {
  res.status(200).json({ status: "ok", timestamp: new Date().toISOString() });
});

// ── 404 handler ───────────────────────────────────────────────────────────────
app.use((req, res) => {
  res.status(404).json({ error: "Not Found", message: `Route ${req.method} ${req.path} not found` });
});

// ── Global error handler ──────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error("Unhandled error:", err);
  res.status(500).json({ error: "Internal Server Error", message: err.message });
});

// ── Start server ──────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`✅ Server running on http://localhost:${PORT}`);
  console.log(`   Part 1 (Rate Limiter): POST /request | GET /stats`);
  console.log(`   Part 2 (Products):     POST /products | GET /products | GET /products/:id | POST /products/:id/media`);
});

module.exports = app;