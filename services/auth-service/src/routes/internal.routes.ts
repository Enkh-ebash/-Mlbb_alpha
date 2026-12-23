import { Router } from "express";
import { getUserElo, setUserElo, getUsersCount, lookupUsers } from "../controllers/internal.controller";
import { areFriends } from "../controllers/friends.controller";
import { requireInternalAuth } from "../middleware/internal-auth";
import { wrap } from "../middleware/async";

// Service-to-service only. Every route requires the shared x-internal-key header,
// and docker-compose does not publish this port beyond localhost.
export const internalRouter = Router();

internalRouter.use(requireInternalAuth);

internalRouter.get("/users/:id", wrap(getUserElo));
internalRouter.patch("/users/:id/elo", wrap(setUserElo));
internalRouter.get("/stats/users-count", wrap(getUsersCount));
internalRouter.get("/users-lookup", wrap(lookupUsers));
internalRouter.get("/friends/check", wrap(async (req, res) => {
  const a = String(req.query.a ?? "");
  const b = String(req.query.b ?? "");
  res.json({ friends: !!a && !!b && (await areFriends(a, b)) });
}));
