import { Router } from "express";
import {
  register,
  login,
  me,
  linkMlbbProfile,
  getLeaderboard,
  getUsersCountPublic,
} from "../controllers/auth.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { rateLimit } from "../middleware/rate-limit";
import { wrap } from "../middleware/async";

export const authRouter = Router();

// Default 20 attempts / 15 min / IP on credential endpoints (brute-force protection).
// Override with AUTH_RATE_LIMIT_MAX (docker-compose raises it for the QA suite).
const credentialsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: Number(process.env.AUTH_RATE_LIMIT_MAX) || 20,
});

authRouter.post("/register", credentialsLimiter, wrap(register));
authRouter.post("/login", credentialsLimiter, wrap(login));
authRouter.get("/me", requireAuth, wrap(me));
authRouter.post("/mlbb-link", requireAuth, wrap(linkMlbbProfile));
authRouter.get("/leaderboard", wrap(getLeaderboard));
authRouter.get("/stats/users-count", wrap(getUsersCountPublic));
