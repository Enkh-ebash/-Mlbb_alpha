import { Response } from "express";
import bcrypt from "bcrypt";
import jwt from "jsonwebtoken";
import { z } from "zod";
import { prisma } from "../config/db";
import { AuthedRequest } from "../middleware/auth.middleware";

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is required");
}
const TOKEN_TTL = "7d";

function signToken(userId: string) {
  return jwt.sign({ userId }, JWT_SECRET as string, { expiresIn: TOKEN_TTL, algorithm: "HS256" });
}

const registerSchema = z.object({
  username: z.string().trim().min(3).max(24),
  email: z.string().trim().toLowerCase().email().max(254),
  // bcrypt only uses the first 72 bytes — cap it so long inputs can't be used for DoS.
  password: z.string().min(8).max(72),
});

export async function register(req: AuthedRequest, res: Response) {
  const parsed = registerSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  const { username, email, password } = parsed.data;

  const existing = await prisma.user.findFirst({
    where: {
      OR: [
        { email: { equals: email, mode: "insensitive" } },
        { username: { equals: username, mode: "insensitive" } },
      ],
    },
  });
  if (existing) {
    return res.status(409).json({ error: "Username or email already in use" });
  }

  const passwordHash = await bcrypt.hash(password, 12);
  // A concurrent duplicate registration hits the unique index -> P2002 -> 409 (errorHandler).
  const user = await prisma.user.create({
    data: { username, email, passwordHash },
  });

  const token = signToken(user.id);
  return res.status(201).json({
    token,
    user: { id: user.id, username: user.username, email: user.email, role: user.role },
  });
}

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1).max(72),
});

// Compared against when the email is unknown, so response time doesn't reveal
// whether an account exists.
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", 12);

export async function login(req: AuthedRequest, res: Response) {
  const parsed = loginSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  const { email, password } = parsed.data;

  // findFirst + insensitive: accounts created before emails were normalised still work.
  const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
  const valid = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !valid) {
    return res.status(401).json({ error: "Invalid email or password" });
  }

  const token = signToken(user.id);
  return res.json({
    token,
    user: { id: user.id, username: user.username, email: user.email, role: user.role },
  });
}

export async function me(req: AuthedRequest, res: Response) {
  const user = await prisma.user.findUnique({
    where: { id: req.userId },
    include: { mlbbProfile: true },
  });
  if (!user) {
    return res.status(404).json({ error: "User not found" });
  }
  const { passwordHash: _omit, ...safeUser } = user;
  return res.json(safeUser);
}

const mlbbLinkSchema = z.object({
  mlbbId: z.string().trim().regex(/^\d{5,15}$/, "mlbbId must be 5-15 digits"),
  zoneId: z.string().trim().regex(/^\d{3,8}$/, "zoneId must be 3-8 digits"),
  inGameName: z.string().trim().min(1).max(32),
});

export async function linkMlbbProfile(req: AuthedRequest, res: Response) {
  const parsed = mlbbLinkSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: parsed.error.flatten() });
  }
  const { mlbbId, zoneId, inGameName } = parsed.data;

  // One MLBB account may only be linked to one platform account (anti-smurf).
  const taken = await prisma.mlbbProfile.findFirst({
    where: { mlbbId, zoneId, NOT: { userId: req.userId! } },
  });
  if (taken) {
    return res.status(409).json({ error: "This MLBB account is already linked to another user" });
  }

  const profile = await prisma.mlbbProfile.upsert({
    where: { userId: req.userId! },
    update: { mlbbId, zoneId, inGameName },
    create: { userId: req.userId!, mlbbId, zoneId, inGameName },
  });

  return res.json(profile);
}

export async function getUsersCountPublic(_req: AuthedRequest, res: Response) {
  const count = await prisma.user.count();
  return res.json({ count });
}

export async function getLeaderboard(req: AuthedRequest, res: Response) {
  const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));

  const users = await prisma.user.findMany({
    orderBy: [{ eloRating: "desc" }, { createdAt: "asc" }],
    take: limit,
    select: { id: true, username: true, eloRating: true, avatarUrl: true },
  });

  return res.json(
    users.map((u: (typeof users)[number], index: number) => ({
      rank: index + 1,
      id: u.id,
      username: u.username,
      eloRating: u.eloRating,
      avatarUrl: u.avatarUrl,
    }))
  );
}
