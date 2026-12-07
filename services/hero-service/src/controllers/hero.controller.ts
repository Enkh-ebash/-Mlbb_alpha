import { Request, Response } from "express";
import { prisma } from "../config/db";
import { syncHeroes } from "../sync/heroSync";

let syncing = false;

export async function listHeroes(_req: Request, res: Response) {
  // Postgres puts NULLs FIRST on DESC by default — heroes without a win rate must go last.
  const heroes = await prisma.hero.findMany({
    orderBy: [{ winRate: { sort: "desc", nulls: "last" } }, { name: "asc" }],
  });
  return res.json(heroes);
}

export async function getHero(req: Request, res: Response) {
  const { id } = req.params;
  const hero = await prisma.hero.findUnique({ where: { id } });
  if (!hero) return res.status(404).json({ error: "Hero not found" });
  return res.json(hero);
}

export async function triggerSync(_req: Request, res: Response) {
  if (syncing) return res.status(409).json({ error: "Sync already running" });
  syncing = true;
  // Fire and forget: the sync takes a while, don't hold the HTTP request open.
  syncHeroes().finally(() => {
    syncing = false;
  });
  return res.status(202).json({ message: "Sync started" });
}
