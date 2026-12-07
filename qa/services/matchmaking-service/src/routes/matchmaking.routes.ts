import { Router } from "express";
import { joinQueue, leaveQueue, queueStatus } from "../controllers/matchmaking.controller";
import { requireAuth } from "../middleware/auth.middleware";
import { wrap } from "../middleware/async";

export const matchmakingRouter = Router();

matchmakingRouter.post("/queue", requireAuth, wrap(joinQueue));
matchmakingRouter.delete("/queue", requireAuth, wrap(leaveQueue));
matchmakingRouter.get("/status", requireAuth, wrap(queueStatus));
