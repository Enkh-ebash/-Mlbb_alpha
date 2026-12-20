import "dotenv/config";
import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth.routes";
import { internalRouter } from "./routes/internal.routes";
import { errorHandler } from "./middleware/error.middleware";
import { ensureAdmin } from "./config/seed-admin";

// Without this, an unhandled promise rejection in any async route handler
// (e.g. a Prisma error) crashes the whole process instead of just failing
// that one request.
process.on("unhandledRejection", (err) => {
  console.error("Unhandled rejection:", err);
});

const app = express();
const PORT = process.env.PORT || 4001;

app.use(cors({
  origin: (
    process.env.CORS_ORIGIN ??
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001"
  ).split(",").map(origin => origin.trim())
}));
app.use(express.json({ limit: "20kb" }));

app.get("/health", (_req, res) => res.json({ service: "auth-service", status: "ok" }));

app.use("/auth", authRouter);
app.use("/internal", internalRouter);

app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`auth-service listening on port ${PORT}`);
  ensureAdmin().catch((err) => console.error("auth-service: admin seeding failed:", err));
});
