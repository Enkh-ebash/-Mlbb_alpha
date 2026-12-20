import "dotenv/config";
import express from "express";
import cors from "cors";
import { errorHandler } from "./middleware/error.middleware";
import { tournamentRouter } from "./routes/tournament.routes";

// Without this, an unhandled promise rejection in any async route handler
// (e.g. a Prisma error) crashes the whole process instead of just failing
// that one request.
process.on("unhandledRejection", (err) => {
  console.error("Unhandled rejection:", err);
});

const app = express();
const PORT = process.env.PORT || 4007;
app.use(cors({
  origin: (
    process.env.CORS_ORIGIN ??
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001"
  ).split(",").map(origin => origin.trim())
}));
app.use(express.json({ limit: "20kb" }));

app.get("/health", (_req, res) => res.json({ service: "tournament-service", status: "ok" }));

app.use("/tournaments", tournamentRouter);

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`tournament-service listening on port ${PORT}`);
});
