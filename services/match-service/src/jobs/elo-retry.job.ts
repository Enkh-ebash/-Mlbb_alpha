import { prisma } from "../config/db";
import { applyEloForResult } from "../controllers/match.controller";

const TICK_MS = 30_000;
let running = false;

/**
 * If elo-service was down when a result was approved, the result stays APPROVED
 * with eloAppliedAt = null. This job keeps re-sending until elo-service confirms
 * (elo-service is idempotent per matchId, so retries can never double-apply).
 */
async function tick() {
  if (running) return;
  running = true;
  try {
    const pending = await prisma.matchResult.findMany({
      where: { status: "APPROVED", eloAppliedAt: null, submittedAt: { lt: new Date(Date.now() - 15_000) } },
      orderBy: { submittedAt: "asc" },
      take: 20,
      select: { id: true },
    });
    for (const r of pending) {
      await applyEloForResult(r.id);
    }
  } catch (err) {
    console.error("match-service: elo retry tick failed:", err);
  } finally {
    running = false;
  }
}

export function startEloRetryJob() {
  setInterval(() => void tick(), TICK_MS);
  console.log(`match-service: elo retry job started (every ${TICK_MS / 1000}s)`);
}
