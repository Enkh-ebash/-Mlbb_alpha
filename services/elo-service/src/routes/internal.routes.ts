import { Router } from "express";
import { applyResult } from "../controllers/elo.controller";
import { requireInternalAuth } from "../middleware/internal-auth";
import { wrap } from "../middleware/async";

// Service-to-service only: requires the shared x-internal-key header.
export const internalRouter = Router();

internalRouter.use(requireInternalAuth);
internalRouter.post("/apply-result", wrap(applyResult));
