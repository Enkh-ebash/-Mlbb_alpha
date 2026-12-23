import { Router } from "express";
import { getUserEloHistory } from "../controllers/elo.controller";
import { wrap } from "../middleware/async";

// Read-only, public (browser-facing) routes.
export const publicRouter = Router();

publicRouter.get("/history/user/:id", wrap(getUserEloHistory));
