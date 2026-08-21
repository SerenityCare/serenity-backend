import express from "express";
import cors from "cors";
import assistantRoutes from "./routes/assistant.routes.js";
import leadsRoutes from "./routes/leads.routes.js";
import contactRoutes from "./routes/contact.routes.js";
import adminRoutes from "./routes/admin.routes.js";
import { env } from "./config/env.js";

const app = express();

app.use(
  cors({
    origin: true,
    credentials: true
  })
);

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true }));

app.get("/health", (req, res) => {
  res.json({
    success: true,
    status: "ok",
    service: "serenity-server",
    port: env.port,
    environment: env.nodeEnv,
    api_contract: "2026-08-21-callback-v2",
    callback_create: "POST /api/leads/callback"
  });
});

app.use("/api/assistant", assistantRoutes);
app.use("/api/leads", leadsRoutes);
app.use("/api/contact", contactRoutes);
app.use("/api/admin", adminRoutes);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    error: `Route not found: ${req.method} ${req.originalUrl}`
  });
});

app.use((error, req, res, next) => {
  console.error("[server-error]", error);

  res.status(error?.status || 500).json({
    success: false,
    error: error?.message || "Internal server error"
  });
});

app.listen(env.port, () => {
  console.log(`[serenity-server] listening on port ${env.port}`);
  console.log(`[serenity-server] health check: http://localhost:${env.port}/health`);
  console.log(`[serenity-server] assistant api: http://localhost:${env.port}/api/assistant`);
  console.log(`[serenity-server] leads api: http://localhost:${env.port}/api/leads`);
  console.log(`[serenity-server] contact api: http://localhost:${env.port}/api/contact`);
  console.log(`[serenity-server] admin api: http://localhost:${env.port}/api/admin`);
});