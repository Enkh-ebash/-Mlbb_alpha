import "dotenv/config";
import express from "express";
import cors from "cors";
import { errorHandler } from "./middleware/error.middleware";
import { matchRouter } from "./routes/match.routes";
import { internalRouter } from "./routes/internal.routes";
import { startEloRetryJob } from "./jobs/elo-retry.job";
import { startLobbyJob } from "./jobs/lobby.job";

// Without this, an unhandled promise rejection in any async route handler
// (e.g. a Prisma error) crashes the whole process instead of just failing
// that one request.
process.on("unhandledRejection", (err) => {
  console.error("Unhandled rejection:", err);
});

const app = express();
const PORT = process.env.PORT || 4004;
app.use(cors({
  origin: (
    process.env.CORS_ORIGIN ??
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001"
  ).split(",").map(origin => origin.trim())
}));
app.use(express.json({ limit: "20kb" }));

app.get("/health", (_req, res) => res.json({ service: "match-service", status: "ok" }));

app.use("/matches", matchRouter);
app.use("/internal", internalRouter);

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`match-service listening on port ${PORT}`);
  startEloRetryJob();
  startLobbyJob();
});
