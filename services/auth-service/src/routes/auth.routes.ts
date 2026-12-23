import { Router } from "express";
import {
  register,
  login,
  me,
  linkMlbbProfile,
  getLeaderboard,
  getUsersCountPublic,
} from "../controllers/auth.controller";
import express from "express";
import {
  getPublicProfile, searchUsers, lookupPublic, getAvatar, getCover,
  updateProfile, uploadAvatar, uploadCover,
} from "../controllers/profile.controller";
import { listFriends, friendStatus, sendRequest, acceptRequest, removeFriendship } from "../controllers/friends.controller";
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

// ---- player profiles (public reads, own writes)
const imageBody = (limit: string) => express.raw({ type: ["image/jpeg", "image/png", "image/webp"], limit });

authRouter.get("/users/search", wrap(searchUsers));
authRouter.get("/users/lookup", wrap(lookupPublic));
authRouter.get("/users/:id", wrap(getPublicProfile));
authRouter.get("/users/:id/avatar", wrap(getAvatar));
authRouter.get("/users/:id/cover", wrap(getCover));
authRouter.patch("/profile", requireAuth, wrap(updateProfile));
authRouter.put("/profile/avatar", requireAuth, imageBody("400kb"), wrap(uploadAvatar));
authRouter.put("/profile/cover", requireAuth, imageBody("1100kb"), wrap(uploadCover));

// ---- friends
authRouter.get("/friends", requireAuth, wrap(listFriends));
authRouter.get("/friends/status/:userId", requireAuth, wrap(friendStatus));
authRouter.post("/friends/request", requireAuth, wrap(sendRequest));
authRouter.post("/friends/:id/accept", requireAuth, wrap(acceptRequest));
authRouter.delete("/friends/:id", requireAuth, wrap(removeFriendship));
