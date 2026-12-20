import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";

const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is required");
}
const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || "http://auth-service:4001";

export interface AuthedRequest extends Request {
  userId?: string;
  authToken?: string;
  role?: string;
}

export function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) {
    return res.status(401).json({ error: "Missing or invalid Authorization header" });
  }

  const token = header.slice("Bearer ".length);

  try {
    const payload = jwt.verify(token, JWT_SECRET as string, { algorithms: ["HS256"] }) as { userId: string };
    req.userId = payload.userId;
    req.authToken = token;
    next();
  } catch {
    return res.status(401).json({ error: "Invalid or expired token" });
  }
}

/** Looks the caller's CURRENT role up in auth-service (so demotions take effect immediately). */
export async function requireModerator(req: AuthedRequest, res: Response, next: NextFunction) {
  try {
    const meRes = await fetch(`${AUTH_SERVICE_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${req.authToken}` },
    });
    if (meRes.status === 401 || meRes.status === 404) {
      return res.status(401).json({ error: "Invalid session" });
    }
    if (!meRes.ok) {
      return res.status(502).json({ error: "Could not verify role with auth-service" });
    }
    const me = (await meRes.json()) as { role: string };
    if (me.role !== "MODERATOR" && me.role !== "ADMIN") {
      return res.status(403).json({ error: "Moderator or admin role required" });
    }
    req.role = me.role;
    next();
  } catch {
    return res.status(502).json({ error: "Could not reach auth-service" });
  }
}
