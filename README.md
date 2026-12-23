# mlbb_play — MLBB competitive platform (diploma project)

FACEIT-style competitive platform for Mobile Legends: Bang Bang.
Backend: Node.js + TypeScript, one microservice per bounded context.
Data: single Postgres instance, one schema per service (logical separation,
cheap to run on a single free-tier VM — see docker-compose.yml).
Event bus / cache: Redis (pub/sub for cross-service events + shared cache).

## Services

| Service | Port | Owns | Status |
|---|---|---|---|
| auth-service | 4001 | users, mlbb_profiles | implemented |
| matchmaking-service | 4002 | matchmaking_queue | implemented |
| elo-service | 4003 | elo_history, performance_baselines | implemented |
| match-service | 4004 | matches, match_results, match_player_stats, moderator_reviews | implemented |
| hero-service | 4005 | heroes, hero_rank_stats, hero_relations, hero_skill_combos | skeleton |
| team-service | 4006 | teams, team_members | skeleton |
| tournament-service | 4007 | tournaments, tournament_registrations, tournament_matches | implemented |
| news-service | 4008 | news | skeleton |
| notification-service | 4009 | none (Redis) | implemented: Socket.IO match chat |

"skeleton" = boots, exposes `GET /health`, ready for real routes to be filled in.
"implemented" = has working routes described below.

## Run everything

```bash
cp .env.example .env     # then edit: JWT_SECRET, INTERNAL_API_KEY, ADMIN_* (see "Admin" below)
docker compose up --build
```

Then check every service is alive:

```bash
for p in 4001 4002 4003 4004 4005 4006 4007 4008 4009; do
  curl -s http://localhost:$p/health; echo
done
```

## auth-service — what's implemented

- `POST /auth/register` — { username, email, password } → creates user, returns JWT
- `POST /auth/login` — { email, password } → returns JWT
- `GET /auth/me` — requires `Authorization: Bearer <token>` → current user + mlbb profile
- `POST /auth/mlbb-link` — requires auth → links { mlbbId, zoneId, inGameName } to the account

Passwords are hashed with bcrypt. JWT secret and DB URL come from environment
variables (see docker-compose.yml). Schema lives in
`services/auth-service/prisma/schema.prisma` — run `npx prisma migrate dev`
inside the container (or locally against DATABASE_URL) to create the tables.

## End-to-end flow (what's wired up so far)

1. Player registers/logs in via **auth-service** → gets a JWT.
2. Player calls `POST /matchmaking/queue` (with that JWT) on **matchmaking-service**.
   It fetches the player's current elo from auth-service and stores them in the queue.
3. Every 5s, matchmaking-service's background job pairs waiting players whose MMR
   is within an expanding window and assigns them a shared `matchId`.
4. When matchmaking-service pairs two players, it automatically calls
   `POST /internal/matches` on **match-service** with
   `{ matchId, playerAId, playerBId }` to create the real match record.
5. A player calls `PATCH /matches/:id/room-code` once they've made a custom room in MLBB.
6. After the game, a player calls `POST /matches/:id/result` with the winner + optional
   per-player K/D/A stats.
7. If the two players **disagree** (or `REQUIRE_ADMIN_APPROVAL=true`) the result becomes
   `PENDING`, the match is closed and it appears in the **admin queue**
   (`GET /matches/results/pending`, web page `/admin`) together with both votes and KDA.
8. An admin (role `ADMIN`/`MODERATOR`, never one of the two players) decides:
   `POST /matches/results/:resultId/review` with
   `{ decision: "APPROVED", winnerId, notes? }` (winnerId is required when the players disagreed)
   or `{ decision: "REJECTED" }` (match is cancelled, no Elo change). A result can be reviewed only once.
9. On approval match-service calls elo-service's `POST /internal/apply-result`. It is idempotent per
   `matchId` (unique `(matchId, userId)` in `elo_history`); if elo-service is down, a retry job in
   match-service re-sends until it confirms.

## tournament-service — what's implemented

- `GET /tournaments`, `GET /tournaments/:id` — public list / detail (registered teams + bracket)
- `POST /tournaments` — moderator/admin: { name, description?, maxTeams (2–64), startsAt? }
- `POST /tournaments/:id/register` — team captain: { teamId }; the team needs 5 starters; maxTeams is enforced under a row lock
- `DELETE /tournaments/:id/register/:teamId` — the registering captain, while registration is open
- `POST /tournaments/:id/start` — moderator: closes registration, seeds teams by Elo, builds the single-elimination bracket (byes for non-power-of-two counts)
- `POST /tournaments/:id/matches/:matchId/result` — moderator: { winnerTeamId }; winner advances, final sets the champion
- `POST /tournaments/:id/cancel` — moderator
- Bracket logic is pure and tested: `cd services/tournament-service && npm test`
- Web: `/tournaments` (list + create) and `/tournaments/[id]` (register, bracket, moderator controls)

## Player profiles, history and direct messages

- Public profile: `GET /auth/users/:id` (username, level/Elo, avatar, cover, bio, in-game name; MLBB ID/Zone stay private), `GET /auth/users/search?q=`, `GET /auth/users/lookup?ids=`
- Own profile: `PATCH /auth/profile` ({ bio, coverUrl: "preset:<name>" | null, removeAvatar }), `PUT /auth/profile/avatar|cover` (raw image body; jpeg/png/webp, type sniffed server-side; the web app center-crops and re-encodes to JPEG before upload). Images live in the `user_images` table. Migration `2_profile_customization` must be applied.
- Match history: `GET /matches/history/user/:id` (approved matches only)
- Direct messages (Socket.IO on notification-service): `dm:inbox`, `dm:history`, `dm:send`, server event `dm:message`. Last 200 messages per conversation are kept in Redis. Needs `AUTH_SERVICE_URL` and `INTERNAL_API_KEY` (already in docker-compose).
- Web: `/profile` (own, editable), `/players/[id]`, `/messages`, player search on the leaderboard.

## FACEIT-style match flow

1. **Queue** (`/matchmaking`) → when paired the player is sent to the **match room** `/match/[id]`.
2. **Ready-check** — both players press Accept within 30 s (`READY_CHECK_SECONDS`). Otherwise the match is cancelled as a no-show (no Elo change).
3. **Hero ban (veto)** — players alternate bans, 2 each (`BANS_PER_PLAYER`), 20 s per turn (`VETO_TURN_SECONDS`). If a turn runs out the server bans a random hero. The step is skipped when hero-service has too few heroes.
4. **Live** — room code, banned-hero reminder, chat, result reporting (both players agree → auto-approved, otherwise admin review), then the Elo change (+/-) is shown.
- State machine lives in match-service (`phase` column, `lobby.job.ts` handles timeouts every 2 s). Countdowns use the server clock. `GET /matches/active/me` returns an unfinished match so the UI can send players back to it.
- Elo history: `GET /elo/history/user/:id` (elo-service, public) → chart + per-match +/- on profiles. Win/loss streak is derived from match history.
- **Friends** (`/friends`): requests, accept/decline, online status (presence over Socket.IO). **Challenge**: invite an online friend to a private 1v1 (invite lives 60 s; accepting creates a match that starts with the same ready-check). 1v1 has no party, so this replaces FACEIT's party/invite.
- New migrations: match-service `2_lobby`, auth-service `3_friends`.

## Admin

* Set `ADMIN_EMAIL`, `ADMIN_USERNAME`, `ADMIN_PASSWORD` in `.env`. auth-service creates that account
  (or promotes the existing one with that e-mail) as `ADMIN` on every start.
* Log in on the web app with that e-mail/password — an **Admin** link appears in the navbar (`/admin`).
* Alternative (no env): `docker compose exec postgres psql -U mlbb -d mlbb_play -c "UPDATE auth.users SET role='ADMIN' WHERE email='you@example.com';"`
  (role is read live, no re-login needed).

## Security notes

* `/internal/*` routes (auth, elo, match, hero `/heroes/sync`) require the `x-internal-key` header
  (`INTERNAL_API_KEY`). Services refuse to start without `JWT_SECRET` / `INTERNAL_API_KEY`.
* Postgres, Redis, elo, tournament and news ports are bound to `127.0.0.1` only.
* Set `CORS_ORIGIN` (comma separated) to your web origin in production, and `AUTH_RATE_LIMIT_MAX=20`.

## Known gaps / next steps

- The performance multiplier uses flat KDA weights (no per-position weights yet; needs hero -> position data).
- KDA is self-reported by each player; there is no screenshot evidence yet (`screenshotUrl` is unused).
- All services share one HS256 `JWT_SECRET`; consider RS256 (auth signs, others verify) later.
- Team members are added by the captain without the invitee's consent (no invite flow yet).
- The web client talks to each service port directly; put an API gateway / reverse proxy in front for production.
- news-service is still a skeleton.
- Tournaments: single elimination only; a recorded match winner cannot be corrected yet (no undo), and results are entered by a moderator, not linked to match-service.
