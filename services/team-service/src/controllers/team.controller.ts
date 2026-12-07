import { Response } from "express";
import { prisma } from "../config/db";
import { AuthedRequest } from "../middleware/auth.middleware";
import { userExists } from "../services/auth-client";

const MAX_STARTERS = 5;
const MAX_SUBSTITUTES = 1;
const POSITIONS = ["GOLD", "JUNGLE", "MID", "EXP", "ROAM"] as const;
type Position = (typeof POSITIONS)[number];

export async function createTeam(req: AuthedRequest, res: Response) {
  const body = req.body as { name?: unknown; tag?: unknown; region?: unknown };
  const userId = req.userId!;

  const name = typeof body.name === "string" ? body.name.trim() : "";
  const tag = typeof body.tag === "string" ? body.tag.trim() : "";
  const region = typeof body.region === "string" ? body.region.trim() : undefined;

  if (!name || !tag) return res.status(400).json({ error: "name and tag are required" });
  if (name.length < 3 || name.length > 24) {
    return res.status(400).json({ error: "name must be 3-24 characters" });
  }
  if (!/^[A-Za-z0-9]{2,5}$/.test(tag)) {
    return res.status(400).json({ error: "tag must be 2-5 letters or digits" });
  }
  if (region && region.length > 32) return res.status(400).json({ error: "region is too long" });

  const alreadyMember = await prisma.teamMember.findUnique({ where: { userId } });
  if (alreadyMember) {
    return res.status(409).json({ error: "Та аль хэдийн багт багтсан байна — эхлээд гарна уу." });
  }

  // Case-insensitive uniqueness ("Team" vs "team").
  const taken = await prisma.team.findFirst({
    where: {
      OR: [{ name: { equals: name, mode: "insensitive" } }, { tag: { equals: tag, mode: "insensitive" } }],
    },
  });
  if (taken) {
    return res.status(409).json({ error: "Баг үүсгэж чадсангүй — нэр/tag аль хэдийн авагдсан байна." });
  }

  // P2002 from a concurrent duplicate is mapped to 409 by errorHandler.
  const team = await prisma.team.create({
    data: {
      name,
      tag,
      region,
      captainUserId: userId,
      members: { create: { userId, status: "STARTER" } },
    },
    include: { members: true },
  });
  return res.status(201).json(team);
}

export async function listTeams(_req: AuthedRequest, res: Response) {
  const teams = await prisma.team.findMany({
    orderBy: [{ eloRating: "desc" }, { createdAt: "asc" }],
    take: 200,
    include: { _count: { select: { members: true } } },
  });
  return res.json(teams);
}

export async function getTeam(req: AuthedRequest, res: Response) {
  const { id } = req.params;
  const team = await prisma.team.findUnique({ where: { id }, include: { members: true } });
  if (!team) return res.status(404).json({ error: "Team not found" });
  return res.json(team);
}

export async function addMember(req: AuthedRequest, res: Response) {
  const { id } = req.params;
  const { userId: targetUserId, status, position } = req.body as {
    userId?: unknown;
    status?: unknown;
    position?: unknown;
  };

  if (typeof targetUserId !== "string" || !targetUserId) {
    return res.status(400).json({ error: "userId is required" });
  }
  const memberStatus = status ?? "STARTER";
  if (memberStatus !== "STARTER" && memberStatus !== "SUBSTITUTE") {
    return res.status(400).json({ error: "status must be STARTER or SUBSTITUTE" });
  }
  if (position !== undefined && position !== null && !POSITIONS.includes(position as Position)) {
    return res.status(400).json({ error: `position must be one of ${POSITIONS.join(", ")}` });
  }

  // The target must be a real account (previously any string was accepted).
  try {
    if (!(await userExists(targetUserId))) {
      return res.status(404).json({ error: "Хэрэглэгч олдсонгүй." });
    }
  } catch {
    return res.status(503).json({ error: "Could not verify the user, try again" });
  }

  type Result = { code: number; body: unknown };

  const result: Result = await prisma.$transaction(
    async (tx): Promise<Result> => {
      // Lock the team row: concurrent "add member" requests are processed one at a time,
      // so the 5+1 limit cannot be bypassed by racing requests.
      await tx.$queryRaw`SELECT id FROM "teams" WHERE id = ${id} FOR UPDATE`;

      const team = await tx.team.findUnique({ where: { id }, include: { members: true } });
      if (!team) return { code: 404, body: { error: "Team not found" } };
      if (team.captainUserId !== req.userId) {
        return { code: 403, body: { error: "Зөвхөн багийн ахлагч гишүүн нэмж чадна." } };
      }

      const starters = team.members.filter((m) => m.status === "STARTER");
      const substitutes = team.members.filter((m) => m.status === "SUBSTITUTE");

      if (memberStatus === "STARTER" && starters.length >= MAX_STARTERS) {
        return { code: 409, body: { error: `Баг аль хэдийн ${MAX_STARTERS} үндсэн тоглогчтой.` } };
      }
      if (memberStatus === "SUBSTITUTE" && substitutes.length >= MAX_SUBSTITUTES) {
        return { code: 409, body: { error: `Баг аль хэдийн ${MAX_SUBSTITUTES} сэлгээтэй.` } };
      }
      if (position && memberStatus === "STARTER" && starters.some((m) => m.position === position)) {
        return { code: 409, body: { error: `${position} байрлал аль хэдийн эзлэгдсэн байна.` } };
      }

      const inAnotherTeam = await tx.teamMember.findUnique({ where: { userId: targetUserId } });
      if (inAnotherTeam) {
        return { code: 409, body: { error: "Энэ тоглогч аль хэдийн багт багтсан байна." } };
      }

      const member = await tx.teamMember.create({
        data: {
          teamId: id,
          userId: targetUserId,
          status: memberStatus,
          position: (position as Position | null | undefined) ?? undefined,
        },
      });
      return { code: 201, body: member };
    },
    { timeout: 10_000 }
  );

  return res.status(result.code).json(result.body);
}

export async function removeMember(req: AuthedRequest, res: Response) {
  const { id, userId: targetUserId } = req.params;
  const requesterId = req.userId!;

  const team = await prisma.team.findUnique({ where: { id } });
  if (!team) return res.status(404).json({ error: "Team not found" });

  const isCaptain = team.captainUserId === requesterId;
  const isSelf = requesterId === targetUserId;

  if (!isCaptain && !isSelf) {
    return res.status(403).json({ error: "Зөвхөн ахлагч эсвэл өөрөө л гарч болно." });
  }

  if (targetUserId === team.captainUserId) {
    return res.status(400).json({
      error: "Ахлагч гарч чадахгүй — багийг татан буулгах (DELETE /teams/:id) эсвэл ахлагчийг шилжүүлнэ үү (POST /teams/:id/transfer).",
    });
  }

  const removed = await prisma.teamMember.deleteMany({ where: { teamId: id, userId: targetUserId } });
  if (removed.count === 0) return res.status(404).json({ error: "Member not found in this team" });
  return res.status(204).send();
}

/** Captain hands the captaincy to another member (so the old captain can then leave). */
export async function transferCaptain(req: AuthedRequest, res: Response) {
  const { id } = req.params;
  const { userId: newCaptainId } = req.body as { userId?: unknown };

  if (typeof newCaptainId !== "string" || !newCaptainId) {
    return res.status(400).json({ error: "userId is required" });
  }

  const team = await prisma.team.findUnique({ where: { id }, include: { members: true } });
  if (!team) return res.status(404).json({ error: "Team not found" });
  if (team.captainUserId !== req.userId) {
    return res.status(403).json({ error: "Зөвхөн ахлагч шилжүүлж чадна." });
  }
  if (!team.members.some((m) => m.userId === newCaptainId)) {
    return res.status(400).json({ error: "Шинэ ахлагч багийн гишүүн байх ёстой." });
  }

  const updated = await prisma.team.update({ where: { id }, data: { captainUserId: newCaptainId } });
  return res.json(updated);
}

/** Captain disbands the team; all members become free to join/create another. */
export async function disbandTeam(req: AuthedRequest, res: Response) {
  const { id } = req.params;

  const team = await prisma.team.findUnique({ where: { id } });
  if (!team) return res.status(404).json({ error: "Team not found" });
  if (team.captainUserId !== req.userId) {
    return res.status(403).json({ error: "Зөвхөн ахлагч багийг татан буулгаж чадна." });
  }

  await prisma.$transaction([
    prisma.teamMember.deleteMany({ where: { teamId: id } }),
    prisma.team.delete({ where: { id } }),
  ]);
  return res.status(204).send();
}
