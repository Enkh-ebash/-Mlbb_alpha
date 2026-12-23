import { Request, Response } from "express";
import { prisma } from "../config/db";

export async function getUserElo(req: Request, res: Response) {
  const { id } = req.params;
  const user = await prisma.user.findUnique({ where: { id } });
  if (!user) return res.status(404).json({ error: "User not found" });
  return res.json({ id: user.id, eloRating: user.eloRating });
}

export async function setUserElo(req: Request, res: Response) {
  const { id } = req.params;
  const { eloRating } = req.body as { eloRating: number };
  if (typeof eloRating !== "number" || !Number.isFinite(eloRating)) {
    return res.status(400).json({ error: "eloRating must be a finite number" });
  }

  const user = await prisma.user.update({
    where: { id },
    data: { eloRating: Math.min(10000, Math.max(0, Math.round(eloRating))) },
  });
  return res.json({ id: user.id, eloRating: user.eloRating });
}

export async function getUsersCount(_req: Request, res: Response) {
  const count = await prisma.user.count();
  return res.json({ count });
}

/** GET /internal/users-lookup?ids=a,b,c -> [{ id, username, inGameName }] (used for the admin review screen). */
export async function lookupUsers(req: Request, res: Response) {
  const ids = String(req.query.ids ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 50);
  if (ids.length === 0) return res.json([]);

  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, username: true, eloRating: true, avatarUrl: true, mlbbProfile: { select: { inGameName: true } } },
  });
  return res.json(
    users.map((u) => ({
      id: u.id,
      username: u.username,
      eloRating: u.eloRating,
      avatarUrl: u.avatarUrl,
      inGameName: u.mlbbProfile?.inGameName ?? null,
    }))
  );
}
