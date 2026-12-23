import { Server, Socket } from "socket.io";
import { redis } from "./redis";

const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || "http://auth-service:4001";
const MATCH_SERVICE_URL = process.env.MATCH_SERVICE_URL || "http://match-service:4004";
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY ?? "";
const INVITE_TTL_SECONDS = 60;

interface AuthedSocket extends Socket {
  userId?: string;
}
type Ack = (res: unknown) => void;

const userRoom = (u: string) => `user:${u}`;
const inviteKey = (from: string, to: string) => `duel:inv:${from}:${to}`;
const isOnline = (io: Server, userId: string) => io.sockets.adapter.rooms.has(userRoom(userId));
const validId = (v: unknown): v is string => typeof v === "string" && v.length > 0 && v.length <= 64;

async function areFriends(a: string, b: string): Promise<boolean> {
  const res = await fetch(
    `${AUTH_SERVICE_URL}/internal/friends/check?a=${encodeURIComponent(a)}&b=${encodeURIComponent(b)}`,
    { headers: { "x-internal-key": INTERNAL_API_KEY } }
  );
  if (!res.ok) throw new Error(`auth-service responded ${res.status}`);
  return ((await res.json()) as { friends: boolean }).friends;
}

/** Online presence + friend duel invites ("party" for a 1v1 game). Invites live 60s in Redis. */
export function attachDuels(io: Server) {
  io.on("connection", (socket: AuthedSocket) => {
    const me = socket.userId;
    if (!me) return;

    // Which of these players are connected right now? (single notification-service instance)
    socket.on("presence:query", (ids: unknown, ack?: Ack) => {
      const list = Array.isArray(ids) ? ids.filter(validId).slice(0, 100) : [];
      ack?.({ ok: true, online: list.filter((id) => isOnline(io, id)) });
    });

    socket.on("duel:invite", async (payload: { to?: unknown }, ack?: Ack) => {
      try {
        const to = payload?.to;
        if (!validId(to) || to === me) return ack?.({ ok: false, error: "Bad request" });
        if (!(await areFriends(me, to))) return ack?.({ ok: false, error: "Зөвхөн найзаа уриалж болно." });
        if (!isOnline(io, to)) return ack?.({ ok: false, error: "Найз онлайн биш байна." });

        const set = await redis.set(inviteKey(me, to), "1", "EX", INVITE_TTL_SECONDS, "NX");
        if (set !== "OK") return ack?.({ ok: false, error: "Урилга аль хэдийн илгээгдсэн." });

        io.to(userRoom(to)).emit("duel:invited", { from: me, expiresInSeconds: INVITE_TTL_SECONDS });
        ack?.({ ok: true });
      } catch (err) {
        console.error("notification-service: duel invite failed:", err);
        ack?.({ ok: false, error: "Урилга илгээж чадсангүй." });
      }
    });

    socket.on("duel:accept", async (payload: { from?: unknown }, ack?: Ack) => {
      try {
        const from = payload?.from;
        if (!validId(from)) return ack?.({ ok: false, error: "Bad request" });
        // DEL returns 1 only for the first caller, so an invite can start at most one match.
        if ((await redis.del(inviteKey(from, me))) !== 1) return ack?.({ ok: false, error: "Урилгын хугацаа дууссан." });

        const res = await fetch(`${MATCH_SERVICE_URL}/internal/friendly-matches`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-internal-key": INTERNAL_API_KEY },
          body: JSON.stringify({ playerAId: from, playerBId: me }),
        });
        const body = (await res.json().catch(() => null)) as { id?: string; error?: string } | null;
        if (!res.ok || !body?.id) {
          const error = res.status === 409 ? "Тоглогчийн нэг нь дуусаагүй тоглолттой байна." : "Тоглолт үүсгэж чадсангүй.";
          io.to(userRoom(from)).emit("duel:declined", { by: me, reason: error });
          return ack?.({ ok: false, error });
        }
        io.to(userRoom(from)).to(userRoom(me)).emit("duel:started", { matchId: body.id });
        ack?.({ ok: true, matchId: body.id });
      } catch (err) {
        console.error("notification-service: duel accept failed:", err);
        ack?.({ ok: false, error: "Тоглолт үүсгэж чадсангүй." });
      }
    });

    socket.on("duel:decline", async (payload: { from?: unknown }, ack?: Ack) => {
      const from = payload?.from;
      if (!validId(from)) return ack?.({ ok: false, error: "Bad request" });
      await redis.del(inviteKey(from, me)).catch(() => 0);
      io.to(userRoom(from)).emit("duel:declined", { by: me, reason: "Татгалзлаа." });
      ack?.({ ok: true });
    });
  });
}
