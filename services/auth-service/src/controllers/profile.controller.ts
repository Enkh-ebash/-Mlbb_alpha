import { Request, Response } from "express";
import { z } from "zod";
import { prisma } from "../config/db";
import { AuthedRequest } from "../middleware/auth.middleware";

/** Cover images that ship with the web app (web/public/art/<name>.jpg). */
export const COVER_PRESETS = ["pharsa", "ling", "brody", "fredrin", "granger", "home"] as const;

const MAX_BYTES = { AVATAR: 300 * 1024, COVER: 1024 * 1024 } as const;
type Kind = keyof typeof MAX_BYTES;

const publicSelect = {
  id: true,
  username: true,
  role: true,
  eloRating: true,
  avatarUrl: true,
  coverUrl: true,
  bio: true,
  createdAt: true,
  mlbbProfile: { select: { inGameName: true } }, // mlbbId / zoneId stay private
} as const;

// ------------------------------------------------------------ public reads

export async function getPublicProfile(req: Request, res: Response) {
  const user = await prisma.user.findUnique({ where: { id: req.params.id }, select: publicSelect });
  if (!user) return res.status(404).json({ error: "User not found" });
  return res.json(user);
}

export async function searchUsers(req: Request, res: Response) {
  const q = String(req.query.q ?? "").replace(/[%_\\]/g, "").trim().slice(0, 24);
  if (q.length < 2) return res.json([]);
  const users = await prisma.user.findMany({
    where: { username: { contains: q, mode: "insensitive" } },
    orderBy: { eloRating: "desc" },
    take: 10,
    select: { id: true, username: true, avatarUrl: true, eloRating: true },
  });
  return res.json(users);
}

/** GET /auth/users/lookup?ids=a,b,c — public fields only (names/avatars for history & chat lists). */
export async function lookupPublic(req: Request, res: Response) {
  const ids = String(req.query.ids ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, 50);
  if (ids.length === 0) return res.json([]);
  const users = await prisma.user.findMany({
    where: { id: { in: ids } },
    select: { id: true, username: true, avatarUrl: true, eloRating: true },
  });
  return res.json(users);
}

async function serveImage(kind: Kind, req: Request, res: Response) {
  const img = await prisma.userImage.findUnique({ where: { userId_kind: { userId: req.params.id, kind } } });
  if (!img) return res.status(404).json({ error: "No image" });
  res.setHeader("Content-Type", img.mime);
  res.setHeader("Content-Disposition", "inline");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("Cross-Origin-Resource-Policy", "cross-origin");
  // The URL carries ?v=<timestamp>, so a new upload gets a new URL and long caching is safe.
  res.setHeader("Cache-Control", "public, max-age=86400");
  return res.send(Buffer.from(img.data));
}

export const getAvatar = (req: Request, res: Response) => serveImage("AVATAR", req, res);
export const getCover = (req: Request, res: Response) => serveImage("COVER", req, res);

// ------------------------------------------------------------ own profile writes

const updateSchema = z.object({
  bio: z.string().trim().max(280).nullable().optional(),
  // "preset:<name>" picks a bundled cover; null resets to the default cover.
  coverUrl: z
    .string()
    .refine((v) => v.startsWith("preset:") && (COVER_PRESETS as readonly string[]).includes(v.slice(7)), "Unknown cover preset")
    .nullable()
    .optional(),
  removeAvatar: z.boolean().optional(),
});

export async function updateProfile(req: AuthedRequest, res: Response) {
  const parsed = updateSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const { bio, coverUrl, removeAvatar } = parsed.data;
  const userId = req.userId!;

  const data: { bio?: string | null; coverUrl?: string | null; avatarUrl?: string | null } = {};
  if (bio !== undefined) data.bio = bio === null || bio === "" ? null : bio;
  if (coverUrl !== undefined) {
    data.coverUrl = coverUrl;
    // Choosing a preset (or resetting) replaces any uploaded cover.
    await prisma.userImage.deleteMany({ where: { userId, kind: "COVER" } });
  }
  if (removeAvatar) {
    data.avatarUrl = null;
    await prisma.userImage.deleteMany({ where: { userId, kind: "AVATAR" } });
  }

  const user = await prisma.user.update({ where: { id: userId }, data, select: publicSelect });
  return res.json(user);
}

/** Detects the real image type from the first bytes — the Content-Type header is never trusted. */
function sniffMime(b: Buffer): "image/jpeg" | "image/png" | "image/webp" | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length > 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length > 12 && b.subarray(0, 4).toString("ascii") === "RIFF" && b.subarray(8, 12).toString("ascii") === "WEBP") return "image/webp";
  return null;
}

async function saveImage(kind: Kind, req: AuthedRequest, res: Response) {
  const body = req.body;
  if (!Buffer.isBuffer(body) || body.length === 0) {
    return res.status(400).json({ error: "Send the image as the raw request body (image/jpeg, image/png or image/webp)" });
  }
  if (body.length > MAX_BYTES[kind]) {
    return res.status(413).json({ error: `Image is too large (max ${Math.round(MAX_BYTES[kind] / 1024)} KB)` });
  }
  const mime = sniffMime(body);
  if (!mime) return res.status(400).json({ error: "Unsupported image type" });

  const userId = req.userId!;
  await prisma.userImage.upsert({
    where: { userId_kind: { userId, kind } },
    update: { mime, data: body },
    create: { userId, kind, mime, data: body },
  });

  const path = `/auth/users/${userId}/${kind === "AVATAR" ? "avatar" : "cover"}?v=${Date.now()}`;
  const user = await prisma.user.update({
    where: { id: userId },
    data: kind === "AVATAR" ? { avatarUrl: path } : { coverUrl: path },
    select: publicSelect,
  });
  return res.json(user);
}

export const uploadAvatar = (req: AuthedRequest, res: Response) => saveImage("AVATAR", req, res);
export const uploadCover = (req: AuthedRequest, res: Response) => saveImage("COVER", req, res);
