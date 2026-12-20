import { Response } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { AuthedRequest } from "../middleware/auth.middleware";
import { fetchTeam } from "../services/team-client";
import { advance, generateBracket, BracketMatch } from "../services/bracket";

const MIN_STARTERS = 5;

const createSchema = z.object({
  name: z.string().trim().min(3).max(60),
  description: z.string().trim().max(500).optional(),
  maxTeams: z.number().int().min(2).max(64).default(8),
  startsAt: z.string().datetime().optional(),
});

export async function createTournament(req: AuthedRequest, res: Response) {
  const parsed = createSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { startsAt, ...rest } = parsed.data;
  const t = await prisma.tournament.create({
    data: { ...rest, startsAt: startsAt ? new Date(startsAt) : undefined, createdBy: req.userId! },
  });
  return res.status(201).json(t);
}

export async function listTournaments(_req: AuthedRequest, res: Response) {
  const list = await prisma.tournament.findMany({
    orderBy: { createdAt: "desc" },
    take: 100,
    include: { _count: { select: { registrations: true } } },
  });
  return res.json(list);
}

export async function getTournament(req: AuthedRequest, res: Response) {
  const t = await prisma.tournament.findUnique({
    where: { id: req.params.id },
    include: {
      registrations: { orderBy: { createdAt: "asc" } },
      matches: { orderBy: [{ round: "asc" }, { position: "asc" }] },
    },
  });
  if (!t) return res.status(404).json({ error: "Tournament not found" });
  return res.json(t);
}

export async function registerTeam(req: AuthedRequest, res: Response) {
  const { id } = req.params;
  const teamId = typeof req.body?.teamId === "string" ? req.body.teamId : "";
  if (!teamId) return res.status(400).json({ error: "teamId is required" });

  let team;
  try {
    team = await fetchTeam(teamId);
  } catch {
    return res.status(503).json({ error: "Could not verify the team, try again" });
  }
  if (!team) return res.status(404).json({ error: "Баг олдсонгүй." });
  if (team.captainUserId !== req.userId) {
    return res.status(403).json({ error: "Зөвхөн багийн ахлагч бүртгүүлж чадна." });
  }
  if (team.members.filter((m) => m.status === "STARTER").length < MIN_STARTERS) {
    return res.status(409).json({ error: `Бүртгүүлэхэд багт ${MIN_STARTERS} үндсэн тоглогч байх ёстой.` });
  }

  const outcome = await prisma.$transaction(async (tx) => {
    // Lock the tournament row so concurrent registrations cannot exceed maxTeams.
    await tx.$queryRaw`SELECT id FROM "tournaments" WHERE id = ${id} FOR UPDATE`;
    const t = await tx.tournament.findUnique({ where: { id }, include: { _count: { select: { registrations: true } } } });
    if (!t) return { code: 404, body: { error: "Tournament not found" } };
    if (t.status !== "REGISTRATION") return { code: 409, body: { error: "Бүртгэл хаагдсан байна." } };
    if (t._count.registrations >= t.maxTeams) return { code: 409, body: { error: "Тэмцээн дүүрсэн байна." } };
    const reg = await tx.tournamentRegistration.create({
      data: { tournamentId: id, teamId: team.id, teamName: team.name, teamTag: team.tag, registeredBy: req.userId! },
    });
    return { code: 201, body: reg };
  });
  return res.status(outcome.code).json(outcome.body);
}

export async function unregisterTeam(req: AuthedRequest, res: Response) {
  const { id, teamId } = req.params;
  const reg = await prisma.tournamentRegistration.findUnique({
    where: { tournamentId_teamId: { tournamentId: id, teamId } },
    include: { tournament: true },
  });
  if (!reg) return res.status(404).json({ error: "Registration not found" });
  if (reg.registeredBy !== req.userId) return res.status(403).json({ error: "Зөвхөн бүртгүүлсэн ахлагч цуцалж чадна." });
  if (reg.tournament.status !== "REGISTRATION") return res.status(409).json({ error: "Бүртгэл хаагдсан байна." });
  await prisma.tournamentRegistration.delete({ where: { id: reg.id } });
  return res.status(204).send();
}

/** Moderator: close registration and build the bracket (seeded by team Elo, best first). */
export async function startTournament(req: AuthedRequest, res: Response) {
  const { id } = req.params;

  const t = await prisma.tournament.findUnique({ where: { id }, include: { registrations: true } });
  if (!t) return res.status(404).json({ error: "Tournament not found" });
  if (t.status !== "REGISTRATION") return res.status(409).json({ error: "Tournament already started or closed" });
  if (t.registrations.length < 2) return res.status(409).json({ error: "Дор хаяж 2 баг бүртгүүлсэн байх ёстой." });

  // Current Elo decides the seeding; fall back to registration order if team-service is unreachable.
  const elo = new Map<string, number>();
  await Promise.all(
    t.registrations.map(async (r) => {
      try {
        elo.set(r.teamId, (await fetchTeam(r.teamId))?.eloRating ?? 0);
      } catch {
        elo.set(r.teamId, 0);
      }
    })
  );
  const seeded = [...t.registrations].sort(
    (a, b) => (elo.get(b.teamId) ?? 0) - (elo.get(a.teamId) ?? 0) || a.createdAt.getTime() - b.createdAt.getTime()
  );
  const bracket = generateBracket(seeded.map((r) => r.teamId));

  const claimed = await prisma.$transaction(async (tx) => {
    // Status guard: two moderators clicking "start" at once cannot both build a bracket.
    const r = await tx.tournament.updateMany({ where: { id, status: "REGISTRATION" }, data: { status: "ONGOING" } });
    if (r.count !== 1) return false;
    await tx.tournamentMatch.createMany({ data: bracket.map((m) => ({ ...m, tournamentId: id })) });
    return true;
  });
  if (!claimed) return res.status(409).json({ error: "Tournament already started" });

  return getTournament(req, res);
}

const resultSchema = z.object({ winnerTeamId: z.string().min(1) });

/** Moderator: record the winner of one bracket match and push them to the next round. */
export async function reportMatchResult(req: AuthedRequest, res: Response) {
  const { id, matchId } = req.params;
  const parsed = resultSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { winnerTeamId } = parsed.data;

  const outcome = await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "tournaments" WHERE id = ${id} FOR UPDATE`;
    const t = await tx.tournament.findUnique({ where: { id } });
    if (!t) return { code: 404, body: { error: "Tournament not found" } };
    if (t.status !== "ONGOING") return { code: 409, body: { error: "Tournament is not ongoing" } };

    const all = await tx.tournamentMatch.findMany({ where: { tournamentId: id } });
    const match = all.find((m) => m.id === matchId);
    if (!match) return { code: 404, body: { error: "Match not found" } };
    if (match.winnerTeamId) return { code: 409, body: { error: "Үр дүн аль хэдийн бүртгэгдсэн." } };
    if (!match.teamAId || !match.teamBId) return { code: 409, body: { error: "Хоёр баг тодорч амжаагүй байна." } };
    if (winnerTeamId !== match.teamAId && winnerTeamId !== match.teamBId) {
      return { code: 400, body: { error: "winnerTeamId must be one of the two teams" } };
    }

    // Reuse the pure bracket logic on an in-memory copy, then persist only what changed.
    const mem: (BracketMatch & { id: string })[] = all.map((m: BracketMatch & { id: string }) => ({ ...m }));
    const cur = mem.find((m) => m.id === matchId)!;
    const next = advance(mem, cur, winnerTeamId);

    await tx.tournamentMatch.update({ where: { id: matchId }, data: { winnerTeamId } });
    if (next) {
      const nextRow = all.find((m) => m.round === next.round && m.position === next.position)!;
      await tx.tournamentMatch.update({
        where: { id: nextRow.id },
        data: { teamAId: next.teamAId, teamBId: next.teamBId },
      });
    } else {
      await tx.tournament.update({ where: { id }, data: { status: "COMPLETED", championTeamId: winnerTeamId } });
    }
    return { code: 200, body: { matchId, winnerTeamId, completed: !next } };
  });
  return res.status(outcome.code).json(outcome.body);
}

export async function cancelTournament(req: AuthedRequest, res: Response) {
  const r = await prisma.tournament.updateMany({
    where: { id: req.params.id, status: { in: ["REGISTRATION", "ONGOING"] } },
    data: { status: "CANCELLED" },
  });
  if (r.count === 0) return res.status(409).json({ error: "Tournament not found or already finished" });
  return res.json({ status: "CANCELLED" });
}
