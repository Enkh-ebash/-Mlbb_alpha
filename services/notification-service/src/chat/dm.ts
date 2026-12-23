import { Server, Socket } from "socket.io";
import { redis } from "./redis";

const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || "http://auth-service:4001";
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY ?? "";

const MAX_TEXT = 500;
const MAX_HISTORY = 200; // per conversation
const INBOX_SIZE = 30;
const RATE_MAX = 8; // messages …
const RATE_WINDOW_MS = 10_000; // … per 10 seconds, per socket

interface AuthedSocket extends Socket {
  userId?: string;
}

export interface DirectMessage {
  from: string;
  to: string;
  text: string;
  at: string;
}

type Ack = (res: unknown) => void;

const convKey = (a: string, b: string) => `dm:${[a, b].sort().join(":")}`;
const inboxKey = (u: string) => `dm:inbox:${u}`;
const userRoom = (u: string) => `user:${u}`;

async function userExists(id: string): Promise<boolean> {
  const res = await fetch(`${AUTH_SERVICE_URL}/internal/users/${encodeURIComponent(id)}`, {
    headers: { "x-internal-key": INTERNAL_API_KEY },
  });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`auth-service responded ${res.status}`);
  return true;
}

/** Direct (1-to-1) chat between any two players. History is kept in Redis (bounded per conversation). */
export function attachDirectMessages(io: Server) {
  io.on("connection", (socket: AuthedSocket) => {
    const me = socket.userId;
    if (!me) return;
    socket.join(userRoom(me)); // every tab of this user receives their messages
    const sentAt: number[] = [];

    // Conversation list: [{ peerId, lastAt }] newest first.
    socket.on("dm:inbox", async (ack?: Ack) => {
      try {
        const raw = await redis.zrevrange(inboxKey(me), 0, INBOX_SIZE - 1, "WITHSCORES");
        const list: { peerId: string; lastAt: string }[] = [];
        for (let i = 0; i < raw.length; i += 2) {
          list.push({ peerId: raw[i], lastAt: new Date(Number(raw[i + 1])).toISOString() });
        }
        ack?.({ ok: true, inbox: list });
      } catch (err) {
        console.error("notification-service: dm inbox failed:", err);
        ack?.({ ok: false, error: "Яриануудыг ачаалж чадсангүй." });
      }
    });

    socket.on("dm:history", async (peerId: unknown, ack?: Ack) => {
      try {
        if (typeof peerId !== "string" || !peerId || peerId.length > 64) return ack?.({ ok: false, error: "Bad request" });
        const raw = await redis.lrange(convKey(me, peerId), -MAX_HISTORY, -1);
        ack?.({ ok: true, messages: raw.map((r) => JSON.parse(r) as DirectMessage) });
      } catch (err) {
        console.error("notification-service: dm history failed:", err);
        ack?.({ ok: false, error: "Түүхийг ачаалж чадсангүй." });
      }
    });

    socket.on("dm:send", async (payload: { to?: unknown; text?: unknown }, ack?: Ack) => {
      try {
        const to = payload?.to;
        const text = typeof payload?.text === "string" ? payload.text.trim().slice(0, MAX_TEXT) : "";
        if (typeof to !== "string" || !to || to.length > 64 || !text) return ack?.({ ok: false, error: "Bad request" });
        if (to === me) return ack?.({ ok: false, error: "Өөртөө мессеж илгээх боломжгүй." });

        const now = Date.now();
        while (sentAt.length && now - sentAt[0] > RATE_WINDOW_MS) sentAt.shift();
        if (sentAt.length >= RATE_MAX) return ack?.({ ok: false, error: "Хэт хурдан бичиж байна — түр хүлээнэ үү." });
        sentAt.push(now);

        let exists: boolean;
        try {
          exists = await userExists(to);
        } catch {
          return ack?.({ ok: false, error: "Хэрэглэгчийг шалгаж чадсангүй, дахин оролдоно уу." });
        }
        if (!exists) return ack?.({ ok: false, error: "Хэрэглэгч олдсонгүй." });

        const message: DirectMessage = { from: me, to, text, at: new Date(now).toISOString() };
        const key = convKey(me, to);
        await redis
          .multi()
          .rpush(key, JSON.stringify(message))
          .ltrim(key, -MAX_HISTORY, -1) // bounded: a flooder cannot fill Redis
          .zadd(inboxKey(me), now, to)
          .zadd(inboxKey(to), now, me)
          .exec();

        io.to(userRoom(me)).to(userRoom(to)).emit("dm:message", message);
        ack?.({ ok: true });
      } catch (err) {
        console.error("notification-service: dm send failed:", err);
        ack?.({ ok: false, error: "Илгээж чадсангүй." });
      }
    });
  });
}
