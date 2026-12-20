import "dotenv/config";
import express from "express";
import cors from "cors";
import { errorHandler } from "./middleware/error.middleware";
import { heroRouter } from "./routes/hero.routes";
import { startHeroSyncJob } from "./sync/heroSync";

process.on("unhandledRejection", (err) => {
  console.error("Unhandled rejection:", err);
});

const app = express();
const PORT = process.env.PORT || 4005;
app.use(cors({
  origin: (
    process.env.CORS_ORIGIN ??
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001"
  ).split(",").map(origin => origin.trim())
}));
app.use(express.json({ limit: "20kb" }));

app.get("/health", (_req, res) => res.json({ service: "hero-service", status: "ok" }));

app.use("/heroes", heroRouter);

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`hero-service listening on port ${PORT}`);
  startHeroSyncJob();
});
