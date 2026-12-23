import { Response } from "express";
import { prisma } from "../config/db";
import { AuthedRequest } from "../middleware/auth.middleware";

const lite = { id: true, username: true, avatarUrl: true, eloRating: true } as const;

/** GET /auth/friends — accepted friends plus pending requests in both directions. */
export async function listFriends(req: AuthedRequest, res: Response) {
  const me = req.userId!;
  const rows = await prisma.friendship.findMany({
    where: { OR: [{ requesterId: me }, { addresseeId: me }] },
    orderBy: { createdAt: "desc" },
    include: { requester: { select: lite }, addressee: { select: lite } },
  });

  const friends: unknown[] = [];
  const incoming: unknown[] = [];
  const outgoing: unknown[] = [];
  for (const r of rows) {
    const other = r.requesterId === me ? r.addressee : r.requester;
    const item = { friendshipId: r.id, user: other };
    if (r.status === "ACCEPTED") friends.push(item);
    else if (r.requesterId === me) outgoing.push(item);
    else incoming.push(item);
  }
  return res.json({ friends, incoming, outgoing });
}

/** GET /auth/friends/status/:userId — how the caller relates to another player (for profile buttons). */
export async function friendStatus(req: AuthedRequest, res: Response) {
  const me = req.userId!;
  const other = req.params.userId;
  const r = await prisma.friendship.findFirst({
    where: { OR: [{ requesterId: me, addresseeId: other }, { requesterId: other, addresseeId: me }] },
  });
  if (!r) return res.json({ status: "NONE" });
  if (r.status === "ACCEPTED") return res.json({ status: "FRIENDS", friendshipId: r.id });
  return res.json({ status: r.requesterId === me ? "OUTGOING" : "INCOMING", friendshipId: r.id });
}

export async function sendRequest(req: AuthedRequest, res: Response) {
  const me = req.userId!;
  const other = typeof req.body?.userId === "string" ? req.body.userId : "";
  if (!other) return res.status(400).json({ error: "userId is required" });
  if (other === me) return res.status(400).json({ error: "Өөрийгөө найзаар нэмэх боломжгүй." });

  const target = await prisma.user.findUnique({ where: { id: other }, select: { id: true } });
  if (!target) return res.status(404).json({ error: "User not found" });

  const existing = await prisma.friendship.findFirst({
    where: { OR: [{ requesterId: me, addresseeId: other }, { requesterId: other, addresseeId: me }] },
  });
  if (existing) {
    if (existing.status === "ACCEPTED") return res.status(409).json({ error: "Аль хэдийн найзууд байна." });
    if (existing.requesterId === me) return res.status(409).json({ error: "Хүсэлт аль хэдийн илгээгдсэн." });
    // They already asked us: sending a request back simply accepts theirs.
    const accepted = await prisma.friendship.update({ where: { id: existing.id }, data: { status: "ACCEPTED" } });
    return res.json({ status: "FRIENDS", friendshipId: accepted.id });
  }

  try {
    const created = await prisma.friendship.create({ data: { requesterId: me, addresseeId: other } });
    return res.status(201).json({ status: "OUTGOING", friendshipId: created.id });
  } catch (err) {
    if ((err as { code?: string })?.code === "P2002") return res.status(409).json({ error: "Хүсэлт аль хэдийн илгээгдсэн." });
    throw err;
  }
}

export async function acceptRequest(req: AuthedRequest, res: Response) {
  // Status + addressee guard in the WHERE: only the invited player can accept, and only once.
  const r = await prisma.friendship.updateMany({
    where: { id: req.params.id, addresseeId: req.userId!, status: "PENDING" },
    data: { status: "ACCEPTED" },
  });
  if (r.count === 0) return res.status(404).json({ error: "Request not found" });
  return res.json({ status: "FRIENDS" });
}

/** Decline an incoming request, cancel an outgoing one, or remove a friend — either side may do it. */
export async function removeFriendship(req: AuthedRequest, res: Response) {
  const me = req.userId!;
  const r = await prisma.friendship.deleteMany({
    where: { id: req.params.id, OR: [{ requesterId: me }, { addresseeId: me }] },
  });
  if (r.count === 0) return res.status(404).json({ error: "Not found" });
  return res.status(204).send();
}

/** Internal: are these two players friends? (used by notification-service before allowing a duel invite) */
export async function areFriends(a: string, b: string): Promise<boolean> {
  const r = await prisma.friendship.findFirst({
    where: {
      status: "ACCEPTED",
      OR: [{ requesterId: a, addresseeId: b }, { requesterId: b, addresseeId: a }],
    },
    select: { id: true },
  });
  return r !== null;
}
