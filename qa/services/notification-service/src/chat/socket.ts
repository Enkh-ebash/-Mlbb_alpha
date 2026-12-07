import { Server, Socket } from "socket.io";
import jwt from "jsonwebtoken";
import { redis } from "./redis";
import { fetchMatch } from "./matchClient";

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is required");
}

// Chat is only open for this long after a match is created — long enough to
// swap the MLBB room code and coordinate, not meant to be a persistent chat.
const CHAT_WINDOW_MS = 40 * 60 * 1000;
const MAX_HISTORY = 100;
const MAX_MESSAGE_LENGTH = 500;
const RATE_LIMIT_MAX = 5; // messages …
const RATE_LIMIT_WINDOW_MS = 5_000; // … per 5 seconds, per socket
const STATUS_RECHECK_MS = 15_000; // how often an open room re-verifies that the lobby is still open

// Once the match reaches one of these, both players have reported a result
// (agreeing or not) and the lobby is considered closed — chat stops too.
const CLOSED_STATUSES = ["COMPLETED", "DISPUTED", "CANCELLED"];

interface AuthedSocket extends Socket {
  userId?: string;
  token?: string;
}

interface ChatMessage {
  userId: string;
  text: string;
  at: string;
}

interface JoinedRoom {
  expiresAt: number; // absolute end of the chat window
  checkedAt: number; // last time we verified the lobby is still open
}

function roomFor(matchId: string) {
  return `match:${matchId}`;
}

export function attachChat(io: Server) {
  io.use((socket: AuthedSocket, next) => {
    const token = socket.handshake.auth?.token as string | undefined;
    if (!token) return next(new Error("missing token"));
    try {
      const payload = jwt.verify(token, JWT_SECRET as string, { algorithms: ["HS256"] }) as { userId: string };
      socket.userId = payload.userId;
      socket.token = token;
      next();
    } catch {
      next(new Error("invalid token"));
    }
  });

  io.on("connection", (socket: AuthedSocket) => {
    const joined = new Map<string, JoinedRoom>();
    const sentAt: number[] = [];

    socket.on("join", async (matchId: string) => {
      try {
        if (typeof matchId !== "string" || !matchId || matchId.length > 64) return;

        let match;
        try {
          match = await fetchMatch(socket.token!, matchId);
        } catch {
          socket.emit("chat_error", "Match мэдээлэл татаж чадсангүй.");
          return;
        }

        if (match.playerAId !== socket.userId && match.playerBId !== socket.userId) {
          socket.emit("chat_error", "Та энэ тоглолтод оролцоогүй байна.");
          return;
        }

        if (CLOSED_STATUSES.includes(match.status)) {
          socket.emit("chat_error", "Лобби хаагдсан байна — үр дүн бүрдсэн.");
          return;
        }

        const expiresAt = new Date(match.createdAt).getTime() + CHAT_WINDOW_MS;
        const remainingMs = expiresAt - Date.now();
        if (remainingMs <= 0) {
          socket.emit("chat_error", "Чатны хугацаа дууссан байна.");
          return;
        }

        socket.join(roomFor(matchId));
        joined.set(matchId, { expiresAt, checkedAt: Date.now() });

        const raw = await redis.lrange(`chat:${matchId}:messages`, -MAX_HISTORY, -1);
        const history: ChatMessage[] = raw.map((r) => JSON.parse(r));

        socket.emit("history", { history, remainingMs });
      } catch (err) {
        console.error("notification-service: join failed:", err);
        socket.emit("chat_error", "Чат руу орж чадсангүй.");
      }
    });

    socket.on("message", async (payload: { matchId?: unknown; text?: unknown }) => {
      try {
        const matchId = payload?.matchId;
        const text = payload?.text;
        if (typeof matchId !== "string" || typeof text !== "string" || !text.trim()) return;

        const room = joined.get(matchId);
        if (!room) return; // must join() first — join already checked eligibility

        const now = Date.now();

        // The chat window is absolute: it closes for everybody, including sockets that joined earlier.
        if (now >= room.expiresAt) {
          socket.leave(roomFor(matchId));
          joined.delete(matchId);
          socket.emit("chat_error", "Чатны хугацаа дууссан байна.");
          return;
        }

        // Per-socket flood control.
        while (sentAt.length && now - sentAt[0] > RATE_LIMIT_WINDOW_MS) sentAt.shift();
        if (sentAt.length >= RATE_LIMIT_MAX) {
          socket.emit("chat_error", "Хэт хурдан бичиж байна — түр хүлээнэ үү.");
          return;
        }
        sentAt.push(now);

        // Periodically re-check that the lobby is still open (results may have been reported since join).
        if (now - room.checkedAt > STATUS_RECHECK_MS) {
          room.checkedAt = now;
          try {
            const match = await fetchMatch(socket.token!, matchId);
            if (CLOSED_STATUSES.includes(match.status)) {
              socket.leave(roomFor(matchId));
              joined.delete(matchId);
              socket.emit("chat_error", "Лобби хаагдсан байна — үр дүн бүрдсэн.");
              return;
            }
          } catch {
            // match-service hiccup: keep the room open, re-check on the next interval
          }
        }

        const message: ChatMessage = {
          userId: socket.userId!,
          text: text.trim().slice(0, MAX_MESSAGE_LENGTH),
          at: new Date(now).toISOString(),
        };

        const key = `chat:${matchId}:messages`;
        await redis
          .multi()
          .rpush(key, JSON.stringify(message))
          .ltrim(key, -MAX_HISTORY, -1) // bounded list: a flooder can't fill Redis
          .pexpireat(key, room.expiresAt) // absolute expiry (never slides, never restarts after expiry)
          .exec();

        io.to(roomFor(matchId)).emit("message", message);
      } catch (err) {
        console.error("notification-service: message failed:", err);
      }
    });
  });
}
