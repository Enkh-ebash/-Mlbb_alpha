import { Router } from "express";
import {
  createTeam,
  listTeams,
  getTeam,
  addMember,
  removeMember,
  transferCaptain,
  disbandTeam,
} from "../controllers/team.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { wrap } from "../middleware/async";

export const teamRouter = Router();

teamRouter.post("/", requireAuth, wrap(createTeam));
teamRouter.get("/", wrap(listTeams));
teamRouter.get("/:id", wrap(getTeam));
teamRouter.delete("/:id", requireAuth, wrap(disbandTeam));
teamRouter.post("/:id/members", requireAuth, wrap(addMember));
teamRouter.delete("/:id/members/:userId", requireAuth, wrap(removeMember));
teamRouter.post("/:id/transfer", requireAuth, wrap(transferCaptain));
