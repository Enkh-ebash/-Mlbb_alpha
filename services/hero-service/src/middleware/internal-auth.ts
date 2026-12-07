import { Request, Response, NextFunction } from "express";
import { timingSafeEqual } from "crypto";

const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY;
if (!INTERNAL_API_KEY) {
  throw new Error("INTERNAL_API_KEY is required");
}

/** Service-to-service guard: callers must send the shared `x-internal-key` header. */
export function requireInternalAuth(req: Request, res: Response, next: NextFunction) {
  const given = Buffer.from(String(req.header("x-internal-key") ?? ""));
  const expected = Buffer.from(INTERNAL_API_KEY as string);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return res.status(403).json({ error: "Internal access denied" });
  }
  next();
}
