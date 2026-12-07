import { Response } from "express";
import { prisma } from "../config/db";
import { AuthedRequest } from "../middleware/auth.middleware";
import { fetchCurrentMmr } from "../services/auth-client";
import { fetchMatchStatus } from "../services/match-client";

const OPEN_MATCH_STATUSES = ["PENDING", "ONGOING"];

/**
 * Returns the user's MATCHED entry if its match is still being played.
 * Entries whose match is over are closed (DONE) so the player can queue again.
 * Throws if match-service cannot be reached (caller answers 503).
 */
async function findOpenMatchedEntry(userId: string) {
  const entries = await prisma.queueEntry.findMany({
    where: { userId, status: "MATCHED" },
    orderBy: { queuedAt: "desc" },
  });

  let open = null;
  for (const entry of entries) {
    if (!entry.matchId) {
      await prisma.queueEntry.update({ where: { id: entry.id }, data: { status: "DONE" } });
      continue;
    }
    // Match record not created yet (job is retrying) counts as "still open".
    const status = entry.matchCreated ? await fetchMatchStatus(entry.matchId) : "PENDING";
    if (status === null || !OPEN_MATCH_STATUSES.includes(status)) {
      await prisma.queueEntry.update({ where: { id: entry.id }, data: { status: "DONE" } });
      continue;
    }
    if (!open) open = entry;
  }
  return open;
}

export async function joinQueue(req: AuthedRequest, res: Response) {
  const userId = req.userId!;

  const existing = await prisma.queueEntry.findFirst({ where: { userId, status: "SEARCHING" } });
  if (existing) {
    return res.status(409).json({ error: "Already searching for a match", entry: existing });
  }

  // A player may not queue again while a previous match is still open.
  try {
    const openMatch = await findOpenMatchedEntry(userId);
    if (openMatch) {
      return res.status(409).json({ error: "You still have an unfinished match", entry: openMatch });
    }
  } catch {
    return res.status(503).json({ error: "Could not verify your current match, try again" });
  }

  let mmr: number;
  try {
    mmr = await fetchCurrentMmr(req.authToken!);
  } catch {
    return res.status(502).json({ error: "Could not reach auth-service to fetch MMR" });
  }

  try {
    const entry = await prisma.queueEntry.create({ data: { userId, mmr, status: "SEARCHING" } });
    return res.status(201).json(entry);
  } catch (err) {
    // Two parallel requests: the partial unique index lets only one through.
    if ((err as { code?: string })?.code === "P2002") {
      return res.status(409).json({ error: "Already searching for a match" });
    }
    throw err;
  }
}

export async function leaveQueue(req: AuthedRequest, res: Response) {
  const userId = req.userId!;

  // updateMany with a status guard: cannot overwrite an entry the matcher just flipped to MATCHED.
  const result = await prisma.queueEntry.updateMany({
    where: { userId, status: "SEARCHING" },
    data: { status: "CANCELLED" },
  });
  if (result.count === 0) {
    return res.status(404).json({ error: "Not currently in queue" });
  }
  return res.json({ status: "CANCELLED" });
}

export async function queueStatus(req: AuthedRequest, res: Response) {
  const userId = req.userId!;

  // Heartbeat — proves the player's browser is still open (see matching.job.ts).
  await prisma.queueEntry.updateMany({
    where: { userId, status: "SEARCHING" },
    data: { lastSeenAt: new Date() },
  });

  const searching = await prisma.queueEntry.findFirst({ where: { userId, status: "SEARCHING" } });
  if (searching) return res.json(searching);

  try {
    const matched = await findOpenMatchedEntry(userId);
    if (matched) return res.json(matched);
  } catch {
    // match-service unreachable: fall back to the latest MATCHED entry rather than lying with IDLE.
    const latest = await prisma.queueEntry.findFirst({
      where: { userId, status: "MATCHED" },
      orderBy: { queuedAt: "desc" },
    });
    if (latest) return res.json(latest);
  }

  return res.json({ status: "IDLE" });
}
