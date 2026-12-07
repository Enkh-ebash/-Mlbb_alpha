import { randomUUID } from "crypto";
import { prisma } from "../config/db";
import { createMatchOnMatchService } from "../services/match-client";

const TICK_MS = 5_000;
const BASE_WINDOW = 50; // ± MMR at queue time
const EXPAND_RATE_PER_SEC = 5; // window grows by this much per second waited
const MAX_WINDOW = 400; // never match players further apart than this
const STALE_AFTER_MS = 30_000; // no heartbeat for this long => player left, drop the entry

function currentWindow(queuedAt: Date): number {
  const elapsedSeconds = (Date.now() - queuedAt.getTime()) / 1000;
  return Math.min(MAX_WINDOW, BASE_WINDOW + elapsedSeconds * EXPAND_RATE_PER_SEC);
}

let running = false;

/** Cancels SEARCHING entries whose client stopped polling (closed tab, lost connection). */
async function dropStaleEntries() {
  const cutoff = new Date(Date.now() - STALE_AFTER_MS);
  const res = await prisma.queueEntry.updateMany({
    where: { status: "SEARCHING", lastSeenAt: { lt: cutoff } },
    data: { status: "CANCELLED" },
  });
  if (res.count > 0) console.log(`matchmaking: dropped ${res.count} stale queue entr${res.count === 1 ? "y" : "ies"}`);
}

/** Retries creating the match record for pairs where match-service was unreachable. */
async function retryMatchCreation() {
  const orphans = await prisma.queueEntry.findMany({
    where: { status: "MATCHED", matchCreated: false, matchId: { not: null }, matchedWith: { not: null } },
    take: 50,
  });

  const handled = new Set<string>();
  for (const e of orphans) {
    if (!e.matchId || !e.matchedWith || handled.has(e.matchId)) continue;
    handled.add(e.matchId);
    try {
      await createMatchOnMatchService({ matchId: e.matchId, playerAId: e.userId, playerBId: e.matchedWith });
      await prisma.queueEntry.updateMany({ where: { matchId: e.matchId }, data: { matchCreated: true } });
      console.log(`matchmaking: match ${e.matchId} created on retry`);
    } catch (err) {
      console.error(`matchmaking: retry for match ${e.matchId} failed:`, err);
    }
  }
}

async function runMatchingTick() {
  await dropStaleEntries();
  await retryMatchCreation();

  const waiting = await prisma.queueEntry.findMany({
    where: { status: "SEARCHING" },
    orderBy: { queuedAt: "asc" },
  });

  const paired = new Set<string>();

  for (let i = 0; i < waiting.length; i++) {
    const a = waiting[i];
    if (paired.has(a.id)) continue;

    let bestMatch: (typeof waiting)[number] | null = null;
    let bestDiff = Infinity;

    for (let j = i + 1; j < waiting.length; j++) {
      const b = waiting[j];
      if (paired.has(b.id)) continue;
      if (a.userId === b.userId) continue; // never pair a player with themselves

      const diff = Math.abs(a.mmr - b.mmr);
      const window = Math.min(currentWindow(a.queuedAt), currentWindow(b.queuedAt));

      if (diff <= window && diff < bestDiff) {
        bestMatch = b;
        bestDiff = diff;
      }
    }

    if (!bestMatch) continue;

    const matchId = randomUUID();
    const matchedAt = new Date();
    const b = bestMatch;

    try {
      // Only flip entries that are STILL searching — a player who cancelled between
      // findMany() and now must not be dragged into a match.
      await prisma.$transaction(async (tx) => {
        const r1 = await tx.queueEntry.updateMany({
          where: { id: a.id, status: "SEARCHING" },
          data: { status: "MATCHED", matchedWith: b.userId, matchId, matchedAt },
        });
        const r2 = await tx.queueEntry.updateMany({
          where: { id: b.id, status: "SEARCHING" },
          data: { status: "MATCHED", matchedWith: a.userId, matchId, matchedAt },
        });
        if (r1.count !== 1 || r2.count !== 1) throw new Error("ENTRY_CHANGED");
      });
    } catch (err) {
      if ((err as Error).message !== "ENTRY_CHANGED") console.error("matchmaking: pairing failed:", err);
      continue;
    }

    paired.add(a.id);
    paired.add(b.id);

    console.log(
      `matchmaking: paired ${a.userId} (mmr ${a.mmr}) with ${b.userId} (mmr ${b.mmr}), diff ${bestDiff}, matchId ${matchId}`
    );

    try {
      await createMatchOnMatchService({ matchId, playerAId: a.userId, playerBId: b.userId });
      await prisma.queueEntry.updateMany({ where: { matchId }, data: { matchCreated: true } });
    } catch (err) {
      // matchCreated stays false -> retryMatchCreation() will keep trying on every tick.
      console.error(`matchmaking: failed to create match ${matchId} on match-service (will retry):`, err);
    }
  }
}

export function startMatchingJob() {
  setInterval(() => {
    if (running) return; // never let ticks overlap
    running = true;
    runMatchingTick()
      .catch((err) => console.error("matchmaking tick failed:", err))
      .finally(() => {
        running = false;
      });
  }, TICK_MS);
  console.log(`matchmaking-service: matching job started (tick every ${TICK_MS}ms)`);
}
