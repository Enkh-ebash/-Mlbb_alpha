import { Router } from "express";
import { listHeroes, getHero, triggerSync } from "../controllers/hero.controller";
import { requireInternalAuth } from "../middleware/internal-auth";
import { wrap } from "../middleware/async";

export const heroRouter = Router();

heroRouter.get("/", wrap(listHeroes));
heroRouter.get("/:id", wrap(getHero));
// Operator-only (x-internal-key): an open sync endpoint let anyone hammer the external API + DB.
heroRouter.post("/sync", requireInternalAuth, wrap(triggerSync));
