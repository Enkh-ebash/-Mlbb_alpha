import { Request, Response } from "express";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/db";
import { AuthedRequest } from "../middleware/auth.middleware";
import { notifyEloService } from "../services/elo-client";
import { lookupUsers, UserSummary } from "../services/auth-client";
import { addSeconds, READY_SECONDS } from "../services/lobby";

/**
 * When true, EVERY reported result (even if both players agree) waits in the
 * admin queue. When false (default) agreeing players are auto-approved and only
 * DISAGREEMENTS go to the admin queue.
 */
const REQUIRE_ADMIN_APPROVAL = process.env.REQUIRE_ADMIN_APPROVAL === "true";

const CLOSED_STATUSES = ["COMPLETED", "DISPUTED", "CANCELLED"];
const MAX_STAT = 99;

type Tx = Prisma.TransactionClient;

function isInt(v: unknown): v is number {
  return typeof v === "number" && Number.isInteger(v) && v >= 0 && v <= MAX_STAT;
}

/** Locks the match row for the rest of the transaction (serialises concurrent votes / reviews). */
async function lockMatch(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "matches" WHERE id = ${id} FOR UPDATE`;
}

// ---------------------------------------------------------------- create

export async function createMatch(req: Request, res: Response) {
  const { matchType, playerAId, playerBId, matchId } = req.body as {
    matchType?: "SOLO_1V1" | "TEAM_5V5";
    playerAId?: string;
    playerBId?: string;
    matchId?: string;
  };

  if (typeof playerAId !== "string" || typeof playerBId !== "string" || !playerAId || !playerBId) {
    return res.status(400).json({ error: "playerAId and playerBId are required" });
  }
  if (playerAId === playerBId) {
    return res.status(400).json({ error: "A player cannot play against themselves" });
  }
  if (matchType && matchType !== "SOLO_1V1" && matchType !== "TEAM_5V5") {
    return res.status(400).json({ error: "Invalid matchType" });
  }

  // Idempotent: matchmaking-service retries creation until it succeeds.
  if (matchId) {
    const existing = await prisma.match.findUnique({ where: { id: matchId } });
    if (existing) return res.status(200).json(existing);
  }

  // Matches paired by matchmaking-service (internal route) start with a ready-check;
  // moderator-created ones are live immediately.
  const viaMatchmaking = req.originalUrl.startsWith("/internal/");
  const match = await prisma.match.create({
    data: {
      id: matchId,
      matchType: matchType ?? "SOLO_1V1",
      playerAId,
      playerBId,
      status: "PENDING",
      ...(viaMatchmaking ? { phase: "READY_CHECK", readyDeadline: addSeconds(READY_SECONDS) } : {}),
    },
  });
  return res.status(201).json(match);
}

/** GET /internal/matches/:id/status — used by matchmaking-service to know when a lobby is over. */
export async function getMatchStatusInternal(req: Request, res: Response) {
  const match = await prisma.match.findUnique({ where: { id: req.params.id }, select: { id: true, status: true } });
  if (!match) return res.status(404).json({ error: "Match not found" });
  return res.json(match);
}

// ---------------------------------------------------------------- read

export async function getMatch(req: AuthedRequest, res: Response) {
  const { id } = req.params;
  const match = await prisma.match.findUnique({
    where: { id },
    include: { result: { include: { review: true } }, stats: true, bans: { orderBy: { order: "asc" } } },
  });
  if (!match) return res.status(404).json({ error: "Match not found" });

  if (req.userId !== match.playerAId && req.userId !== match.playerBId) {
    return res.status(403).json({ error: "You are not a participant in this match" });
  }
  // serverNow lets the client render countdowns without trusting its own clock.
  return res.json({ ...match, serverNow: new Date().toISOString() });
}

export async function setRoomCode(req: AuthedRequest, res: Response) {
  const { id } = req.params;
  const raw = (req.body as { roomCode?: unknown }).roomCode;

  if (typeof raw !== "string" || !raw.trim()) {
    return res.status(400).json({ error: "roomCode is required" });
  }
  const roomCode = raw.trim();
  if (roomCode.length > 32) {
    return res.status(400).json({ error: "roomCode is too long (max 32)" });
  }

  const match = await prisma.match.findUnique({ where: { id } });
  if (!match) return res.status(404).json({ error: "Match not found" });

  if (req.userId !== match.playerAId && req.userId !== match.playerBId) {
    return res.status(403).json({ error: "You are not a participant in this match" });
  }
  if (CLOSED_STATUSES.includes(match.status)) {
    return res.status(409).json({ error: "Лобби хаагдсан — өрөөний кодыг өөрчилж болохгүй." });
  }
  if (match.phase !== "LIVE") {
    return res.status(409).json({ error: "Эхлээд хоёр тал бэлэн болж, ban шатыг дуусгана уу." });
  }

  const updated = await prisma.match.update({ where: { id }, data: { roomCode, status: "ONGOING" } });
  return res.json(updated);
}

// ---------------------------------------------------------------- results

type Outcome =
  | { kind: "NOT_FOUND" }
  | { kind: "FORBIDDEN" }
  | { kind: "CLOSED" }
  | { kind: "NOT_LIVE" }
  | { kind: "BAD_WINNER" }
  | { kind: "WAITING" }
  | { kind: "APPROVED"; resultId: string; winnerId: string }
  | { kind: "PENDING_REVIEW"; resultId: string }
  | { kind: "DISPUTED"; resultId: string };

/** Writes player stats (from the two votes), approves the result and closes the match. Runs inside a tx. */
async function finalizeApproved(tx: Tx, matchId: string, winnerId: string, submittedBy: string) {
  const votes = await tx.matchResultVote.findMany({ where: { matchId } });

  await tx.matchPlayerStat.createMany({
    data: votes.map((v) => ({
      matchId,
      userId: v.userId,
      kills: v.kills ?? 0,
      deaths: v.deaths ?? 0,
      assists: v.assists ?? 0,
      isMvp: v.isMvp ?? false,
    })),
    skipDuplicates: true, // effective now: @@unique([matchId, userId])
  });

  const result = await tx.matchResult.upsert({
    where: { matchId },
    update: { winnerId, status: "APPROVED", submittedBy },
    create: { matchId, winnerId, status: "APPROVED", submittedBy },
  });
  await tx.match.update({ where: { id: matchId }, data: { status: "COMPLETED" } });
  return result;
}

/** Sends an APPROVED result to elo-service; marks it applied on success. Safe to call repeatedly. */
export async function applyEloForResult(resultId: string): Promise<boolean> {
  const result = await prisma.matchResult.findUnique({
    where: { id: resultId },
    include: { match: { include: { stats: true } } },
  });
  if (!result || result.status !== "APPROVED") return false;
  if (result.eloAppliedAt) return true;

  const ok = await notifyEloService({
    matchId: result.matchId,
    matchType: result.match.matchType,
    winnerId: result.winnerId,
    playerAId: result.match.playerAId,
    playerBId: result.match.playerBId,
    stats: result.match.stats.map((s) => ({
      userId: s.userId,
      kills: s.kills,
      deaths: s.deaths,
      assists: s.assists,
      isMvp: s.isMvp,
    })),
  });

  if (ok) {
    await prisma.matchResult.update({ where: { id: resultId }, data: { eloAppliedAt: new Date() } });
  }
  return ok;
}

export async function submitResult(req: AuthedRequest, res: Response) {
  const { id } = req.params;
  const userId = req.userId!;
  const body = req.body as { winnerId?: unknown; kills?: unknown; deaths?: unknown; assists?: unknown; isMvp?: unknown };

  if (typeof body.winnerId !== "string" || !body.winnerId) {
    return res.status(400).json({ error: "winnerId is required" });
  }
  for (const key of ["kills", "deaths", "assists"] as const) {
    if (body[key] !== undefined && !isInt(body[key])) {
      return res.status(400).json({ error: `${key} must be an integer between 0 and ${MAX_STAT}` });
    }
  }
  if (body.isMvp !== undefined && typeof body.isMvp !== "boolean") {
    return res.status(400).json({ error: "isMvp must be a boolean" });
  }

  const winnerId = body.winnerId;
  const stat = {
    kills: body.kills as number | undefined,
    deaths: body.deaths as number | undefined,
    assists: body.assists as number | undefined,
    isMvp: body.isMvp as boolean | undefined,
  };

  const outcome: Outcome = await prisma.$transaction(
    async (tx): Promise<Outcome> => {
      await lockMatch(tx, id);
      const match = await tx.match.findUnique({ where: { id } });
      if (!match) return { kind: "NOT_FOUND" };
      if (userId !== match.playerAId && userId !== match.playerBId) return { kind: "FORBIDDEN" };
      if (CLOSED_STATUSES.includes(match.status)) return { kind: "CLOSED" };
      if (match.phase !== "LIVE") return { kind: "NOT_LIVE" };
      if (winnerId !== match.playerAId && winnerId !== match.playerBId) return { kind: "BAD_WINNER" };

      await tx.matchResultVote.upsert({
        where: { matchId_userId: { matchId: id, userId } },
        update: { winnerId, ...stat },
        create: { matchId: id, userId, winnerId, ...stat },
      });

      const votes = await tx.matchResultVote.findMany({ where: { matchId: id }, orderBy: { createdAt: "asc" } });
      if (votes.length < 2) return { kind: "WAITING" };

      const [v1, v2] = votes;
      const agree = v1.winnerId === v2.winnerId;

      if (agree && !REQUIRE_ADMIN_APPROVAL) {
        const result = await finalizeApproved(tx, id, v1.winnerId, userId);
        return { kind: "APPROVED", resultId: result.id, winnerId: v1.winnerId };
      }

      // Disagreement (or admin approval required): park it for an admin. The lobby closes.
      const result = await tx.matchResult.upsert({
        where: { matchId: id },
        update: { status: "PENDING" },
        create: { matchId: id, winnerId: v1.winnerId, status: "PENDING", submittedBy: userId },
      });
      await tx.match.update({ where: { id }, data: { status: "DISPUTED" } });
      return agree ? { kind: "PENDING_REVIEW", resultId: result.id } : { kind: "DISPUTED", resultId: result.id };
    },
    { timeout: 10_000 }
  );

  switch (outcome.kind) {
    case "NOT_FOUND":
      return res.status(404).json({ error: "Match not found" });
    case "FORBIDDEN":
      return res.status(403).json({ error: "You are not a participant in this match" });
    case "CLOSED":
      return res.status(409).json({ error: "Лобби хаагдсан — энэ тоглолтын үр дүн аль хэдийн бүрдсэн." });
    case "NOT_LIVE":
      return res.status(409).json({ error: "Тоглолт эхлээгүй байна — эхлээд бэлэн болж, ban шатыг дуусгана уу." });
    case "BAD_WINNER":
      return res.status(400).json({ error: "winnerId must be one of the two players in this match" });
    case "WAITING":
      return res.status(200).json({ status: "WAITING_FOR_OPPONENT" });
    case "APPROVED":
      // Outside the tx; failures are retried by the elo-retry job.
      await applyEloForResult(outcome.resultId);
      return res.status(200).json({ status: "APPROVED", winnerId: outcome.winnerId, resultId: outcome.resultId });
    case "PENDING_REVIEW":
      return res.status(200).json({ status: "PENDING_REVIEW", resultId: outcome.resultId });
    case "DISPUTED":
      return res.status(200).json({ status: "DISPUTED", resultId: outcome.resultId });
  }
}

// ---------------------------------------------------------------- admin review

function describePlayer(id: string, users: Record<string, UserSummary>) {
  const u = users[id];
  return { id, username: u?.username ?? null, inGameName: u?.inGameName ?? null, eloRating: u?.eloRating ?? null };
}

/** GET /matches/results/pending — everything an admin needs to decide, in one payload. */
export async function listPendingResults(_req: AuthedRequest, res: Response) {
  const results = await prisma.matchResult.findMany({
    where: { status: "PENDING" },
    include: { match: { include: { votes: { orderBy: { createdAt: "asc" } } } } },
    orderBy: { submittedAt: "asc" },
    take: 100,
  });

  const ids = results.flatMap((r) => [r.match.playerAId, r.match.playerBId]);
  const users = await lookupUsers(ids);

  return res.json(
    results.map((r) => {
      const votes = r.match.votes;
      const agreed = votes.length === 2 && votes[0].winnerId === votes[1].winnerId;
      return {
        id: r.id,
        matchId: r.matchId,
        submittedAt: r.submittedAt,
        agreed,
        reason: agreed ? "ADMIN_APPROVAL_REQUIRED" : "PLAYERS_DISAGREE",
        match: {
          id: r.match.id,
          roomCode: r.match.roomCode,
          createdAt: r.match.createdAt,
          playerA: describePlayer(r.match.playerAId, users),
          playerB: describePlayer(r.match.playerBId, users),
        },
        votes: votes.map((v) => ({
          userId: v.userId,
          winnerId: v.winnerId,
          kills: v.kills,
          deaths: v.deaths,
          assists: v.assists,
          isMvp: v.isMvp,
          createdAt: v.createdAt,
        })),
      };
    })
  );
}

type ReviewOutcome =
  | { kind: "NOT_FOUND" }
  | { kind: "NOT_PENDING" }
  | { kind: "FORBIDDEN" }
  | { kind: "NEED_WINNER" }
  | { kind: "OK"; review: Prisma.ModeratorReviewGetPayload<object>; approvedResultId?: string };

export async function reviewResult(req: AuthedRequest, res: Response) {
  const { resultId } = req.params;
  const { decision, winnerId, notes } = req.body as {
    decision?: string;
    winnerId?: string;
    notes?: string;
  };

  if (decision !== "APPROVED" && decision !== "REJECTED") {
    return res.status(400).json({ error: "decision must be APPROVED or REJECTED" });
  }
  if (notes !== undefined && (typeof notes !== "string" || notes.length > 500)) {
    return res.status(400).json({ error: "notes must be a string up to 500 chars" });
  }
  const moderatorId = req.userId!;

  const first = await prisma.matchResult.findUnique({ where: { id: resultId }, select: { matchId: true } });
  if (!first) return res.status(404).json({ error: "Result not found" });

  const outcome: ReviewOutcome = await prisma.$transaction(
    async (tx): Promise<ReviewOutcome> => {
      await lockMatch(tx, first.matchId);

      const result = await tx.matchResult.findUnique({
        where: { id: resultId },
        include: { match: { include: { votes: true } } },
      });
      if (!result) return { kind: "NOT_FOUND" };
      // Only PENDING results can be reviewed — prevents double-applying Elo / reviewing twice.
      if (result.status !== "PENDING") return { kind: "NOT_PENDING" };

      const { playerAId, playerBId, votes } = result.match;
      if (moderatorId === playerAId || moderatorId === playerBId) return { kind: "FORBIDDEN" };

      let finalWinner: string | undefined;
      if (decision === "APPROVED") {
        const agreed = votes.length === 2 && votes[0].winnerId === votes[1].winnerId;
        finalWinner = winnerId ?? (agreed ? votes[0].winnerId : undefined);
        if (!finalWinner || (finalWinner !== playerAId && finalWinner !== playerBId)) {
          return { kind: "NEED_WINNER" };
        }
      }

      const review = await tx.moderatorReview.create({
        data: { matchResultId: resultId, moderatorId, decision, notes, winnerId: finalWinner },
      });

      if (decision === "APPROVED") {
        await finalizeApproved(tx, result.matchId, finalWinner!, result.submittedBy);
        return { kind: "OK", review, approvedResultId: resultId };
      }

      // REJECTED: no Elo change; the match is cancelled (previously it stayed DISPUTED forever).
      await tx.matchResult.update({ where: { id: resultId }, data: { status: "REJECTED" } });
      await tx.match.update({ where: { id: result.matchId }, data: { status: "CANCELLED" } });
      return { kind: "OK", review };
    },
    { timeout: 10_000 }
  );

  switch (outcome.kind) {
    case "NOT_FOUND":
      return res.status(404).json({ error: "Result not found" });
    case "NOT_PENDING":
      return res.status(409).json({ error: "This result has already been reviewed" });
    case "FORBIDDEN":
      return res.status(403).json({ error: "You cannot review a match you played in" });
    case "NEED_WINNER":
      return res.status(400).json({
        error: "winnerId is required (must be one of the two players) because the players did not agree",
      });
    case "OK":
      if (outcome.approvedResultId) await applyEloForResult(outcome.approvedResultId);
      return res.json(outcome.review);
  }
}

// ---------------------------------------------------------------- stats

export async function getUserStats(req: Request, res: Response) {
  const { id } = req.params;

  const completedMatches = await prisma.match.findMany({
    where: { OR: [{ playerAId: id }, { playerBId: id }], result: { status: "APPROVED" } },
    include: { result: true },
  });

  const matchesPlayed = completedMatches.length;
  const wins = completedMatches.filter((m) => m.result?.winnerId === id).length;
  const winRate = matchesPlayed > 0 ? wins / matchesPlayed : 0;

  const statAggregate = await prisma.matchPlayerStat.aggregate({
    where: { userId: id },
    _avg: { kills: true, deaths: true, assists: true },
    _count: { _all: true },
  });

  const mvpCount = await prisma.matchPlayerStat.count({ where: { userId: id, isMvp: true } });
  const statsCount = statAggregate._count._all;

  return res.json({
    userId: id,
    matchesPlayed,
    wins,
    losses: matchesPlayed - wins,
    winRate: Math.round(winRate * 1000) / 1000,
    avgKills: Math.round((statAggregate._avg.kills ?? 0) * 10) / 10,
    avgDeaths: Math.round((statAggregate._avg.deaths ?? 0) * 10) / 10,
    avgAssists: Math.round((statAggregate._avg.assists ?? 0) * 10) / 10,
    mvpRate: statsCount > 0 ? Math.round((mvpCount / statsCount) * 1000) / 1000 : 0,
  });
}

export async function getMatchesCount(_req: Request, res: Response) {
  const count = await prisma.match.count({ where: { result: { status: "APPROVED" } } });
  return res.json({ count });
}

// ---------------------------------------------------------------- history

/** GET /matches/history/user/:id?limit=20 — public list of a player's finished (approved) matches, newest first. */
export async function getUserHistory(req: Request, res: Response) {
  const { id } = req.params;
  const limit = Math.min(50, Math.max(1, Number(req.query.limit) || 20));

  const matches = await prisma.match.findMany({
    where: { OR: [{ playerAId: id }, { playerBId: id }], result: { status: "APPROVED" } },
    orderBy: { createdAt: "desc" },
    take: limit,
    include: { result: true, stats: { where: { userId: id } } },
  });

  return res.json(
    matches.map((m) => {
      const stat = m.stats[0];
      return {
        id: m.id,
        playedAt: m.result?.submittedAt ?? m.createdAt,
        opponentId: m.playerAId === id ? m.playerBId : m.playerAId,
        won: m.result?.winnerId === id,
        kills: stat?.kills ?? null,
        deaths: stat?.deaths ?? null,
        assists: stat?.assists ?? null,
        isMvp: stat?.isMvp ?? false,
      };
    })
  );
}
