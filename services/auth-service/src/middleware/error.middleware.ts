import { Request, Response, NextFunction } from "express";

export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  console.error(err);
  if (res.headersSent) return;
  if ((err as { type?: string })?.type === "entity.too.large") return res.status(413).json({ error: "Payload too large" });
  const code = (err as { code?: string })?.code;
  // Never leak Prisma / internal messages to the client.
  if (code === "P2002") return res.status(409).json({ error: "Already exists" });
  if (code === "P2025") return res.status(404).json({ error: "Not found" });
  return res.status(500).json({ error: "Internal server error" });
}
