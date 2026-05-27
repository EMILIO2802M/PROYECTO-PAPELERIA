import cors from "cors";
import express from "express";
import helmet from "helmet";
import morgan from "morgan";

import { env } from "./config/env.js";
import { catalogRouter } from "./routes/catalog.routes.js";
import { authRouter } from "./routes/auth.routes.js";
import { healthRouter } from "./routes/health.routes.js";
import { ordersRouter } from "./routes/orders.routes.js";

export const app = express();

app.use(helmet());
app.use(
  cors({
    origin: [env.FRONTEND_URL, /^http:\/\/localhost:\d+$/, /^http:\/\/127\.0\.0\.1:\d+$/]
  })
);
app.use(express.json());
app.use(morgan("dev"));

app.use("/api", healthRouter);
app.use("/api", authRouter);
app.use("/api", catalogRouter);
app.use("/api", ordersRouter);

app.use((_, res) => {
  res.status(404).json({ message: "Ruta no encontrada" });
});

app.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(error);
  const detail = error instanceof Error ? error.message : String(error);
  res.status(500).json({ message: "Error interno del servidor", detail });
});
