import { Request, Response } from "express";
import { prisma } from "../config/db";
import { getUserElo, setUserElo } from "../services/auth-client";
import {
  BASE_K,
  expectedScore,
  eloDelta,
  weightedScore,
  performanceMultiplier,
  applyMultiplier,
  updateBaseline,
} from "../services/elo-math";

interface PlayerStatInput {
  userId: string;
  kills: number;
  deaths: number;
  assists: number;
  isMvp: boolean;
}

interface ApplyResultBody {
  matchId: string;
  matchType: string;
  winnerId: string;
  playerAId: string;
  playerBId: string;
  stats: PlayerStatInput[];
}

const BASELINE_KEY = "global";

async function getBaseline() {
  return prisma.performanceBaseline.upsert({
    where: { key: BASELINE_KEY },
    update: {},
    create: { key: BASELINE_KEY, avgWeightedScore: 5.0, sampleSize: 0 },
  });
}

/**
 * POST /internal/apply-result — idempotent per matchId.
 *
 * 1. Validate (winner must be one of the two players).
 * 2. Read both Elo values ONCE (so one player's write can't leak into the other's calculation).
 * 3. Compute both deltas from the same snapshot.
 * 4. "Claim" the match by inserting both EloHistory rows in one transaction. The
 *    @@unique([matchId, userId]) constraint makes a second/concurrent call fail with
 *    P2002 -> we answer 200 { alreadyApplied: true } and change nothing.
 * 5. Write the new ratings to auth-service. If that fails, the claim is rolled back
 *    so the caller can safely retry.
 */
export async function applyResult(req: Request, res: Response) {
  const { matchId, winnerId, playerAId, playerBId, stats } = req.body as ApplyResultBody;

  if (!matchId || !winnerId || !playerAId || !playerBId) {
    return res.status(400).json({ error: "matchId, winnerId, playerAId, playerBId are required" });
  }
  if (playerAId === playerBId) {
    return res.status(400).json({ error: "playerAId and playerBId must differ" });
  }
  if (winnerId !== playerAId && winnerId !== playerBId) {
    return res.status(400).json({ error: "winnerId must be playerAId or playerBId" });
  }

  const already = await prisma.eloHistory.findFirst({ where: { matchId } });
  if (already) return res.json({ matchId, alreadyApplied: true });

  const statByUser = new Map((Array.isArray(stats) ? stats : []).map((s) => [s.userId, s]));

  try {
    const [eloA, eloB] = await Promise.all([getUserElo(playerAId), getUserElo(playerBId)]);
    const baseline = await getBaseline();

    const players = [
      { userId: playerAId, before: eloA, opponentElo: eloB },
      { userId: playerBId, before: eloB, opponentElo: eloA },
    ].map((p) => {
      const won = winnerId === p.userId;
      const baseDelta = eloDelta(BASE_K, won ? 1 : 0, expectedScore(p.before, p.opponentElo));
      const stat = statByUser.get(p.userId);

      let multiplier = 1;
      let score: number | null = null;
      if (stat) {
        score = weightedScore(stat.kills, stat.deaths, stat.assists);
        multiplier = performanceMultiplier(score, baseline.avgWeightedScore, stat.isMvp === true);
      }

      const delta = applyMultiplier(baseDelta, multiplier, won);
      const after = Math.max(0, p.before + delta);
      return { userId: p.userId, eloBefore: p.before, eloAfter: after, delta, multiplier, score };
    });

    // Claim the match (idempotency barrier).
    try {
      await prisma.$transaction([
        ...players.map((p) =>
          prisma.eloHistory.create({
            data: { userId: p.userId, matchId, eloBefore: p.eloBefore, eloAfter: p.eloAfter, delta: p.delta },
          })
        ),
      ]);
    } catch (err) {
      if ((err as { code?: string })?.code === "P2002") {
        return res.json({ matchId, alreadyApplied: true });
      }
      throw err;
    }

    try {
      await Promise.all(players.map((p) => setUserElo(p.userId, p.eloAfter)));
    } catch (err) {
      // Roll the claim back so a retry can apply the result cleanly.
      await prisma.eloHistory.deleteMany({ where: { matchId } }).catch(() => undefined);
      throw err;
    }

    // Update the rolling baseline once, sequentially, after the Elo is safely written.
    let avg = baseline.avgWeightedScore;
    let n = baseline.sampleSize;
    for (const p of players) {
      if (p.score === null) continue;
      const u = updateBaseline(avg, n, p.score);
      avg = u.avg;
      n = u.sampleSize;
    }
    if (n !== baseline.sampleSize) {
      await prisma.performanceBaseline.update({
        where: { key: BASELINE_KEY },
        data: { avgWeightedScore: avg, sampleSize: n },
      });
    }

    return res.json({
      matchId,
      players: players.map(({ score: _s, ...rest }) => rest),
    });
  } catch (err) {
    console.error("elo-service: failed to apply result:", err);
    return res.status(502).json({ error: "Failed to apply result (auth-service unreachable?)" });
  }
}

/** GET /elo/history/user/:id?limit=30 — public; oldest first so it can be drawn as a line chart. */
export async function getUserEloHistory(req: Request, res: Response) {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 30));
  const rows = await prisma.eloHistory.findMany({
    where: { userId: req.params.id },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: { matchId: true, eloBefore: true, eloAfter: true, delta: true, createdAt: true },
  });
  return res.json(rows.reverse().map((r) => ({ ...r, at: r.createdAt })));
}
