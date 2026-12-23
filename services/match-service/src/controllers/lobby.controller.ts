import { Request, Response } from "express";
import { MatchStatus, Prisma } from "@prisma/client";
import { prisma } from "../config/db";
import { AuthedRequest } from "../middleware/auth.middleware";
import { fetchHeroes, HeroLite } from "../services/hero-client";
import { addSeconds, advanceAfterBan, READY_SECONDS, TURN_SECONDS, vetoPossible, Tx } from "../services/lobby";

const OPEN: MatchStatus[] = ["PENDING", "ONGOING"];

async function lockMatch(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "matches" WHERE id = ${id} FOR UPDATE`;
}

async function heroesOrEmpty(): Promise<HeroLite[]> {
  try {
    return await fetchHeroes();
  } catch {
    return [];
  }
}

/** POST /matches/:id/accept — ready-check. When both players accepted, the veto (or the live lobby) starts. */
export async function acceptMatch(req: AuthedRequest, res: Response) {
  const { id } = req.params;
  const userId = req.userId!;
  const heroes = await heroesOrEmpty(); // outside the transaction: may hit the network

  const result = await prisma.$transaction(async (tx) => {
    await lockMatch(tx, id);
    const m = await tx.match.findUnique({ where: { id } });
    if (!m) return { code: 404, body: { error: "Match not found" } };
    if (userId !== m.playerAId && userId !== m.playerBId) return { code: 403, body: { error: "You are not a participant in this match" } };
    if (!OPEN.includes(m.status) || m.phase !== "READY_CHECK") return { code: 409, body: { error: "Бэлэн болох шат дууссан." } };
    if (m.readyDeadline && m.readyDeadline.getTime() < Date.now()) return { code: 409, body: { error: "Хугацаа дууслаа." } };

    const readyA = m.readyA || userId === m.playerAId;
    const readyB = m.readyB || userId === m.playerBId;
    const data: Prisma.MatchUpdateInput = { readyA, readyB };

    if (readyA && readyB) {
      if (vetoPossible(heroes)) {
        data.phase = "VETO";
        data.turnUserId = m.playerAId;
        data.turnDeadline = addSeconds(TURN_SECONDS);
      } else {
        data.phase = "LIVE"; // hero list not available — skip the veto instead of blocking the match
      }
      data.readyDeadline = null;
    }
    await tx.match.update({ where: { id }, data });
    return { code: 200, body: { ok: true } };
  });
  return res.status(result.code).json(result.body);
}

/** POST /matches/:id/ban { heroId } — only the player whose turn it is. */
export async function banHero(req: AuthedRequest, res: Response) {
  const { id } = req.params;
  const userId = req.userId!;
  const heroId = typeof req.body?.heroId === "string" ? req.body.heroId : "";
  if (!heroId) return res.status(400).json({ error: "heroId is required" });

  const heroes = await heroesOrEmpty();
  const hero = heroes.find((h) => h.id === heroId);
  if (!hero) return res.status(400).json({ error: "Unknown hero" });

  const result = await prisma.$transaction(async (tx) => {
    await lockMatch(tx, id);
    const m = await tx.match.findUnique({ where: { id }, include: { bans: true } });
    if (!m) return { code: 404, body: { error: "Match not found" } };
    if (userId !== m.playerAId && userId !== m.playerBId) return { code: 403, body: { error: "You are not a participant in this match" } };
    if (!OPEN.includes(m.status) || m.phase !== "VETO") return { code: 409, body: { error: "Ban шат идэвхгүй байна." } };
    if (m.turnUserId !== userId) return { code: 409, body: { error: "Таны ээлж биш байна." } };
    if (m.turnDeadline && m.turnDeadline.getTime() < Date.now()) return { code: 409, body: { error: "Хугацаа дууслаа." } };
    if (m.bans.some((b) => b.heroId === heroId)) return { code: 409, body: { error: "Энэ баатар аль хэдийн ban хийгдсэн." } };

    const order = m.bans.length + 1;
    await tx.matchBan.create({
      data: { matchId: id, userId, heroId, heroName: hero.name, heroImage: hero.imageUrl, order },
    });
    await advanceAfterBan(tx, m, order);
    return { code: 200, body: { ok: true } };
  });
  return res.status(result.code).json(result.body);
}

/** GET /matches/active/me — the caller's unfinished match, if any (so the UI can send them back to it). */
export async function getMyActiveMatch(req: AuthedRequest, res: Response) {
  const userId = req.userId!;
  const m = await prisma.match.findFirst({
    where: { status: { in: OPEN }, OR: [{ playerAId: userId }, { playerBId: userId }] },
    orderBy: { createdAt: "desc" },
    select: { id: true, phase: true, status: true },
  });
  return res.json(m ?? null);
}

/**
 * POST /internal/friendly-matches { matchId?, playerAId, playerBId } — private duel between two friends
 * (called by notification-service once the invited friend accepted). Starts with the same ready-check.
 */
export async function createFriendlyMatch(req: Request, res: Response) {
  const { playerAId, playerBId } = req.body as { playerAId?: string; playerBId?: string };
  if (typeof playerAId !== "string" || typeof playerBId !== "string" || !playerAId || !playerBId || playerAId === playerBId) {
    return res.status(400).json({ error: "playerAId and playerBId are required and must differ" });
  }
  const busy = await prisma.match.findFirst({
    where: {
      status: { in: OPEN },
      OR: [{ playerAId }, { playerBId }, { playerAId: playerBId }, { playerBId: playerBId }],
    },
    select: { id: true },
  });
  if (busy) return res.status(409).json({ error: "A player already has an unfinished match" });

  const match = await prisma.match.create({
    data: { playerAId, playerBId, status: "PENDING", phase: "READY_CHECK", readyDeadline: addSeconds(READY_SECONDS) },
  });
  return res.status(201).json(match);
}
