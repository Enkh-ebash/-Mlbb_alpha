import { Router } from "express";
import {
  createTournament, listTournaments, getTournament, registerTeam, unregisterTeam,
  startTournament, reportMatchResult, cancelTournament,
} from "../controllers/tournament.controller";
import { requireAuth, requireModerator } from "../middleware/auth.middleware";
import { wrap } from "../middleware/async";

export const tournamentRouter = Router();

tournamentRouter.get("/", wrap(listTournaments));
tournamentRouter.get("/:id", wrap(getTournament));
tournamentRouter.post("/", requireAuth, wrap(requireModerator), wrap(createTournament));
tournamentRouter.post("/:id/register", requireAuth, wrap(registerTeam));
tournamentRouter.delete("/:id/register/:teamId", requireAuth, wrap(unregisterTeam));
tournamentRouter.post("/:id/start", requireAuth, wrap(requireModerator), wrap(startTournament));
tournamentRouter.post("/:id/cancel", requireAuth, wrap(requireModerator), wrap(cancelTournament));
tournamentRouter.post("/:id/matches/:matchId/result", requireAuth, wrap(requireModerator), wrap(reportMatchResult));
