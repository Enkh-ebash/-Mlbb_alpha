import { Router } from "express";
import {
  createMatch,
  getMatch,
  setRoomCode,
  submitResult,
  listPendingResults,
  reviewResult,
  getUserStats,
  getMatchesCount,
  getUserHistory,
} from "../controllers/match.controller";
import { acceptMatch, banHero, getMyActiveMatch } from "../controllers/lobby.controller";
import { requireAuth, requireModerator } from "../middleware/auth.middleware";
import { wrap } from "../middleware/async";

export const matchRouter = Router();

// Manual match creation is a moderator/admin tool only (players are paired by matchmaking-service).
matchRouter.post("/", requireAuth, requireModerator, wrap(createMatch));

matchRouter.get("/stats/count", wrap(getMatchesCount));
matchRouter.get("/stats/user/:id", wrap(getUserStats));
matchRouter.get("/history/user/:id", wrap(getUserHistory));

// Admin review queue — declared before "/:id" routes for clarity.
matchRouter.get("/results/pending", requireAuth, requireModerator, wrap(listPendingResults));
matchRouter.post("/results/:resultId/review", requireAuth, requireModerator, wrap(reviewResult));

matchRouter.get("/active/me", requireAuth, wrap(getMyActiveMatch));
matchRouter.get("/:id", requireAuth, wrap(getMatch));
matchRouter.post("/:id/accept", requireAuth, wrap(acceptMatch));
matchRouter.post("/:id/ban", requireAuth, wrap(banHero));
matchRouter.patch("/:id/room-code", requireAuth, wrap(setRoomCode));
matchRouter.post("/:id/result", requireAuth, wrap(submitResult));
