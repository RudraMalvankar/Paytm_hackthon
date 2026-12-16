import express from "express";
import cors from "cors";
import { attachActor } from "./middleware/auth.js";
import workflowRoutes from "./routes/workflow.js";
import integrationRoutes from "./routes/integrations.js";

export function createApp() {
  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "5mb" }));
  app.use(attachActor);

  app.get("/health", (_req, res) => {
    res.json({ status: "ok", service: "stockbridge-api-gateway" });
  });

  app.use("/api/workflow", workflowRoutes);
  app.use("/api", integrationRoutes);

  return app;
}

if (process.env.NODE_ENV !== "test") {
  const PORT = process.env.PORT || 4000;
  const app = createApp();
  app.listen(PORT, () => {
    console.log(`Paytm StockBridge API Gateway listening on http://localhost:${PORT}`);
  });
}
