import "dotenv/config";
import express from "express";
import cors from "cors";
import { createServer } from "http";
import { Server } from "socket.io";
import { attachChat } from "./chat/socket";
import { attachDirectMessages } from "./chat/dm";
import { attachDuels } from "./chat/duel";

// Without this, an unhandled promise rejection in any async handler crashes
// the whole process instead of just failing that one request.
process.on("unhandledRejection", (err) => {
  console.error("Unhandled rejection:", err);
});

const app = express();
const PORT = process.env.PORT || 4009;
app.use(cors({
  origin: (
    process.env.CORS_ORIGIN ??
    "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001"
  ).split(",").map(origin => origin.trim())
}));
app.use(express.json({ limit: "20kb" }));

app.get("/health", (_req, res) => res.json({ service: "notification-service", status: "ok" }));

const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: (
      process.env.CORS_ORIGIN ??
      "http://localhost:3000,http://127.0.0.1:3000,http://localhost:3001,http://127.0.0.1:3001"
    ).split(",").map((origin) => origin.trim()),
  },
});
attachChat(io);
attachDirectMessages(io);
attachDuels(io);

httpServer.listen(PORT, () => {
  console.log(`notification-service listening on port ${PORT} (http + websocket)`);
});
