import { Router } from "express";
import { createMatch, getMatchStatusInternal } from "../controllers/match.controller";
import { createFriendlyMatch } from "../controllers/lobby.controller";
import { requireInternalAuth } from "../middleware/internal-auth";
import { wrap } from "../middleware/async";

// Service-to-service only: requires the shared x-internal-key header.
export const internalRouter = Router();

internalRouter.use(requireInternalAuth);
internalRouter.post("/matches", wrap(createMatch));
internalRouter.get("/matches/:id/status", wrap(getMatchStatusInternal));
internalRouter.post("/friendly-matches", wrap(createFriendlyMatch));
