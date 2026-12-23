import { prisma } from "../config/db";
import { fetchHeroes } from "../services/hero-client";
import { advanceAfterBan, Tx } from "../services/lobby";

const TICK_MS = 2_000;
let running = false;

async function lockMatch(tx: Tx, id: string) {
  await tx.$queryRaw`SELECT id FROM "matches" WHERE id = ${id} FOR UPDATE`;
}

/** Ready-check timed out: whoever did not accept is a no-show and the lobby is cancelled (no Elo change). */
async function expireReadyChecks() {
  const expired = await prisma.match.findMany({
    where: { status: "PENDING", phase: "READY_CHECK", readyDeadline: { lt: new Date() } },
    select: { id: true },
    take: 50,
  });
  for (const { id } of expired) {
    await prisma.$transaction(async (tx) => {
      await lockMatch(tx, id);
      const m = await tx.match.findUnique({ where: { id } });
      if (!m || m.phase !== "READY_CHECK" || m.status !== "PENDING") return;
      if (m.readyA && m.readyB) return;
      await tx.match.update({ where: { id }, data: { status: "CANCELLED", cancelReason: "NO_SHOW" } });
      console.log(`match-service: ready-check expired, match ${id} cancelled (no-show)`);
    });
  }
}

/** A player let their veto turn run out: ban a random hero for them so the lobby never stalls. */
async function expireVetoTurns() {
  const stalled = await prisma.match.findMany({
    where: { status: { in: ["PENDING", "ONGOING"] }, phase: "VETO", turnDeadline: { lt: new Date() } },
    select: { id: true },
    take: 50,
  });
  if (stalled.length === 0) return;

  let heroes: Awaited<ReturnType<typeof fetchHeroes>> = [];
  try {
    heroes = await fetchHeroes();
  } catch {
    /* handled below: no heroes -> finish the veto */
  }

  for (const { id } of stalled) {
    await prisma.$transaction(async (tx) => {
      await lockMatch(tx, id);
      const m = await tx.match.findUnique({ where: { id }, include: { bans: true } });
      if (!m || m.phase !== "VETO" || !m.turnUserId || !m.turnDeadline || m.turnDeadline.getTime() >= Date.now()) return;

      const taken = new Set(m.bans.map((b) => b.heroId));
      const pool = heroes.filter((h) => !taken.has(h.id));
      if (pool.length === 0) {
        await tx.match.update({ where: { id }, data: { phase: "LIVE", turnUserId: null, turnDeadline: null } });
        return;
      }
      const hero = pool[Math.floor(Math.random() * pool.length)];
      const order = m.bans.length + 1;
      await tx.matchBan.create({
        data: { matchId: id, userId: m.turnUserId, heroId: hero.id, heroName: hero.name, heroImage: hero.imageUrl, order, auto: true },
      });
      await advanceAfterBan(tx, m, order);
    });
  }
}

export function startLobbyJob() {
  setInterval(() => {
    if (running) return;
    running = true;
    Promise.all([expireReadyChecks(), expireVetoTurns()])
      .catch((err) => console.error("match-service: lobby tick failed:", err))
      .finally(() => {
        running = false;
      });
  }, TICK_MS);
  console.log(`match-service: lobby job started (tick every ${TICK_MS}ms)`);
}
