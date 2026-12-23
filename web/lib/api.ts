// Base URLs for each backend microservice. On the web, "localhost" works
// directly (unlike the Android emulator, which needs 10.0.2.2) since the
// browser and Docker Compose are both running on the same machine during
// local development.
export const API_HOSTS = {
  auth: process.env.NEXT_PUBLIC_AUTH_URL ?? "http://localhost:4001",
  matchmaking: process.env.NEXT_PUBLIC_MATCHMAKING_URL ?? "http://localhost:4002",
  elo: process.env.NEXT_PUBLIC_ELO_URL ?? "http://localhost:4003",
  match: process.env.NEXT_PUBLIC_MATCH_URL ?? "http://localhost:4004",
  hero: process.env.NEXT_PUBLIC_HERO_URL ?? "http://localhost:4005",
  team: process.env.NEXT_PUBLIC_TEAM_URL ?? "http://localhost:4006",
  tournament: process.env.NEXT_PUBLIC_TOURNAMENT_URL ?? "http://localhost:4007",
} as const;

/** Turns a stored image reference into a browser URL ("preset:x" = bundled art, "/auth/..." = auth-service upload). */
export function resolveImage(path: string | null | undefined): string | null {
  if (!path) return null;
  if (path.startsWith("preset:")) return `/art/${path.slice(7)}.jpg`;
  if (path.startsWith("/auth/")) return `${API_HOSTS.auth}${path}`;
  return null;
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

/** Turns the backend's error payload (string OR zod `flatten()` object) into a readable message. */
function parseError(data: unknown, status: number): string {
  const e = (data as { error?: unknown } | null)?.error;
  if (typeof e === "string") return e;
  if (e && typeof e === "object") {
    const { fieldErrors, formErrors } = e as {
      fieldErrors?: Record<string, string[]>;
      formErrors?: string[];
    };
    const msgs = [
      ...Object.entries(fieldErrors ?? {}).flatMap(([field, list]) => (list ?? []).map((m) => `${field}: ${m}`)),
      ...(formErrors ?? []),
    ];
    if (msgs.length) return msgs.join("; ");
  }
  return `Request failed (${status})`;
}

async function request<T>(url: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(url, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...options.headers,
    },
  });

  const data = await res.json().catch(() => null);

  if (!res.ok) {
    throw new ApiError(parseError(data, res.status), res.status);
  }

  return data as T;
}

export function authHeader(token: string): HeadersInit {
  return { Authorization: `Bearer ${token}` };
}

export interface PendingPlayer {
  id: string;
  username: string | null;
  inGameName: string | null;
  eloRating: number | null;
}

export interface PendingResult {
  id: string;
  matchId: string;
  submittedAt: string;
  agreed: boolean;
  reason: "PLAYERS_DISAGREE" | "ADMIN_APPROVAL_REQUIRED";
  match: { id: string; roomCode: string | null; createdAt: string; playerA: PendingPlayer; playerB: PendingPlayer };
  votes: {
    userId: string;
    winnerId: string;
    kills: number | null;
    deaths: number | null;
    assists: number | null;
    isMvp: boolean | null;
  }[];
}

export interface PublicProfile {
  id: string;
  username: string;
  role: string;
  eloRating: number;
  avatarUrl: string | null;
  coverUrl: string | null;
  bio: string | null;
  createdAt: string;
  mlbbProfile: { inGameName: string } | null;
}

export interface PlayerLite {
  id: string;
  username: string;
  avatarUrl: string | null;
  eloRating: number;
}

export interface HistoryItem {
  id: string;
  playedAt: string;
  opponentId: string;
  won: boolean;
  kills: number | null;
  deaths: number | null;
  assists: number | null;
  isMvp: boolean;
}

export interface RoomMatch {
  id: string;
  playerAId: string;
  playerBId: string;
  roomCode: string | null;
  status: string;
  /** Missing when match-service is an older build: treat as LIVE. */
  phase?: "READY_CHECK" | "VETO" | "LIVE";
  readyA: boolean;
  readyB: boolean;
  readyDeadline: string | null;
  turnUserId: string | null;
  turnDeadline: string | null;
  cancelReason: string | null;
  bans?: { order: number; userId: string; heroId: string; heroName: string; heroImage: string | null; auto: boolean }[];
  result?: { status: string; winnerId: string } | null;
  serverNow: string;
}

export interface EloPoint {
  matchId: string;
  eloBefore: number;
  eloAfter: number;
  delta: number;
  at: string;
}

export interface FriendEntry {
  friendshipId: string;
  user: PlayerLite;
}

export type FriendStatus =
  | { status: "NONE" }
  | { status: "FRIENDS" | "OUTGOING" | "INCOMING"; friendshipId: string };

export type TournamentStatus = "REGISTRATION" | "ONGOING" | "COMPLETED" | "CANCELLED";

export interface TournamentSummary {
  id: string;
  name: string;
  description: string | null;
  status: TournamentStatus;
  maxTeams: number;
  startsAt: string | null;
  _count: { registrations: number };
}

export interface TournamentDetail extends Omit<TournamentSummary, "_count"> {
  championTeamId: string | null;
  registrations: { id: string; teamId: string; teamName: string; teamTag: string; registeredBy: string }[];
  matches: {
    id: string;
    round: number;
    position: number;
    teamAId: string | null;
    teamBId: string | null;
    winnerTeamId: string | null;
    isBye: boolean;
  }[];
}

export const api = {
  auth: {
    register: (body: { username: string; email: string; password: string }) =>
      request<{ token: string; user: { id: string; username: string; email: string; role: string } }>(
        `${API_HOSTS.auth}/auth/register`,
        { method: "POST", body: JSON.stringify(body) }
      ),
    login: (body: { email: string; password: string }) =>
      request<{ token: string; user: { id: string; username: string; email: string; role: string } }>(
        `${API_HOSTS.auth}/auth/login`,
        { method: "POST", body: JSON.stringify(body) }
      ),
    linkMlbb: (token: string, body: { mlbbId: string; zoneId: string; inGameName: string }) =>
      request<{ mlbbId: string; zoneId: string; inGameName: string }>(`${API_HOSTS.auth}/auth/mlbb-link`, {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify(body),
      }),
    publicProfile: (id: string) => request<PublicProfile>(`${API_HOSTS.auth}/auth/users/${encodeURIComponent(id)}`),
    search: (q: string) => request<PlayerLite[]>(`${API_HOSTS.auth}/auth/users/search?q=${encodeURIComponent(q)}`),
    lookup: (ids: string[]) =>
      request<PlayerLite[]>(`${API_HOSTS.auth}/auth/users/lookup?ids=${encodeURIComponent(ids.join(","))}`),
    updateProfile: (
      token: string,
      body: { bio?: string | null; coverUrl?: string | null; removeAvatar?: boolean }
    ) =>
      request<PublicProfile>(`${API_HOSTS.auth}/auth/profile`, {
        method: "PATCH",
        headers: authHeader(token),
        body: JSON.stringify(body),
      }),
    uploadImage: async (token: string, kind: "avatar" | "cover", image: Blob): Promise<PublicProfile> => {
      const res = await fetch(`${API_HOSTS.auth}/auth/profile/${kind}`, {
        method: "PUT",
        headers: { ...authHeader(token), "Content-Type": image.type },
        body: image,
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) throw new ApiError(parseError(data, res.status), res.status);
      return data as PublicProfile;
    },
    me: (token: string) =>
      request<{
        id: string;
        username: string;
        email: string;
        role: string;
        eloRating: number;
        createdAt?: string;
        avatarUrl?: string | null;
        coverUrl?: string | null;
        bio?: string | null;
        mlbbProfile: { mlbbId: string; zoneId: string; inGameName: string } | null;
      }>(`${API_HOSTS.auth}/auth/me`, { headers: authHeader(token) }),
  },
  matchmaking: {
    joinQueue: (token: string) =>
      request<{ id: string; status: string; mmr: number }>(`${API_HOSTS.matchmaking}/matchmaking/queue`, {
        method: "POST",
        headers: authHeader(token),
      }),
    leaveQueue: (token: string) =>
      request<{ id: string; status: string }>(`${API_HOSTS.matchmaking}/matchmaking/queue`, {
        method: "DELETE",
        headers: authHeader(token),
      }),
    status: (token: string) =>
      request<{
        status: string;
        matchId?: string;
        matchedWith?: string;
        queuedAt?: string;
      }>(`${API_HOSTS.matchmaking}/matchmaking/status`, { headers: authHeader(token) }),
  },
  match: {
    get: (token: string, matchId: string) =>
      request<{
        id: string;
        playerAId: string;
        playerBId: string;
        roomCode: string | null;
        status: string;
        result?: { status: string; winnerId: string } | null;
      }>(`${API_HOSTS.match}/matches/${matchId}`, { headers: authHeader(token) }),
    room: (token: string, matchId: string) =>
      request<RoomMatch>(`${API_HOSTS.match}/matches/${matchId}`, { headers: authHeader(token) }),
    accept: (token: string, matchId: string) =>
      request(`${API_HOSTS.match}/matches/${matchId}/accept`, { method: "POST", headers: authHeader(token) }),
    ban: (token: string, matchId: string, heroId: string) =>
      request(`${API_HOSTS.match}/matches/${matchId}/ban`, {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({ heroId }),
      }),
    active: (token: string) =>
      request<{ id: string; phase: string; status: string } | null>(`${API_HOSTS.match}/matches/active/me`, {
        headers: authHeader(token),
      }),
    setRoomCode: (token: string, matchId: string, roomCode: string) =>
      request<{ id: string; roomCode: string; status: string }>(
        `${API_HOSTS.match}/matches/${matchId}/room-code`,
        { method: "PATCH", headers: authHeader(token), body: JSON.stringify({ roomCode }) }
      ),
    submitResult: (
      token: string,
      matchId: string,
      body: { winnerId: string; kills?: number; deaths?: number; assists?: number; isMvp?: boolean }
    ) =>
      request<
        | { status: "WAITING_FOR_OPPONENT" }
        | { status: "APPROVED"; winnerId: string; resultId: string }
        | { status: "PENDING_REVIEW"; resultId: string }
        | { status: "DISPUTED"; resultId: string }
      >(`${API_HOSTS.match}/matches/${matchId}/result`, {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify(body),
      }),
    history: (userId: string, limit = 20) =>
      request<HistoryItem[]>(`${API_HOSTS.match}/matches/history/user/${encodeURIComponent(userId)}?limit=${limit}`),
    userStats: (userId: string) =>
      request<{
        userId: string;
        matchesPlayed: number;
        wins: number;
        losses: number;
        winRate: number;
        avgKills: number;
        avgDeaths: number;
        avgAssists: number;
        mvpRate: number;
      }>(`${API_HOSTS.match}/matches/stats/user/${userId}`),
  },
  admin: {
    pending: (token: string) =>
      request<PendingResult[]>(`${API_HOSTS.match}/matches/results/pending`, { headers: authHeader(token) }),
    review: (
      token: string,
      resultId: string,
      body: { decision: "APPROVED" | "REJECTED"; winnerId?: string; notes?: string }
    ) =>
      request<{ id: string; decision: string }>(`${API_HOSTS.match}/matches/results/${resultId}/review`, {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify(body),
      }),
  },
  leaderboard: {
    top: (limit = 50) =>
      request<
        { rank: number; id: string; username: string; eloRating: number; avatarUrl: string | null }[]
      >(`${API_HOSTS.auth}/auth/leaderboard?limit=${limit}`),
  },
  stats: {
    usersCount: () => request<{ count: number }>(`${API_HOSTS.auth}/auth/stats/users-count`),
    matchesCount: () => request<{ count: number }>(`${API_HOSTS.match}/matches/stats/count`),
  },
  hero: {
    list: () =>
      request<
        {
          id: string;
          externalId: number;
          name: string;
          imageUrl: string | null;
          winRate: number | null;
          pickRate: number | null;
          banRate: number | null;
        }[]
      >(`${API_HOSTS.hero}/heroes`),
  },
  team: {
    list: () =>
      request<
        {
          id: string;
          name: string;
          tag: string;
          captainUserId: string;
          eloRating: number;
          _count: { members: number };
        }[]
      >(`${API_HOSTS.team}/teams`),
    get: (teamId: string) =>
      request<{
        id: string;
        name: string;
        tag: string;
        captainUserId: string;
        eloRating: number;
        region: string | null;
        members: {
          id: string;
          userId: string;
          status: "STARTER" | "SUBSTITUTE";
          position: string | null;
        }[];
      }>(`${API_HOSTS.team}/teams/${teamId}`),
    create: (token: string, body: { name: string; tag: string; region?: string }) =>
      request<{ id: string }>(`${API_HOSTS.team}/teams`, {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify(body),
      }),
    addMember: (
      token: string,
      teamId: string,
      body: { userId: string; status?: "STARTER" | "SUBSTITUTE"; position?: string }
    ) =>
      request(`${API_HOSTS.team}/teams/${teamId}/members`, {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify(body),
      }),
    removeMember: async (token: string, teamId: string, userId: string) => {
      const res = await fetch(`${API_HOSTS.team}/teams/${teamId}/members/${userId}`, {
        method: "DELETE",
        headers: authHeader(token),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        throw new ApiError(parseError(data, res.status), res.status);
      }
    },
  },
  tournament: {
    list: () => request<TournamentSummary[]>(`${API_HOSTS.tournament}/tournaments`),
    get: (id: string) => request<TournamentDetail>(`${API_HOSTS.tournament}/tournaments/${id}`),
    create: (token: string, body: { name: string; description?: string; maxTeams: number }) =>
      request<{ id: string }>(`${API_HOSTS.tournament}/tournaments`, {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify(body),
      }),
    register: (token: string, id: string, teamId: string) =>
      request(`${API_HOSTS.tournament}/tournaments/${id}/register`, {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({ teamId }),
      }),
    start: (token: string, id: string) =>
      request(`${API_HOSTS.tournament}/tournaments/${id}/start`, { method: "POST", headers: authHeader(token) }),
    cancel: (token: string, id: string) =>
      request(`${API_HOSTS.tournament}/tournaments/${id}/cancel`, { method: "POST", headers: authHeader(token) }),
    reportResult: (token: string, id: string, matchId: string, winnerTeamId: string) =>
      request(`${API_HOSTS.tournament}/tournaments/${id}/matches/${matchId}/result`, {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({ winnerTeamId }),
      }),
  },
  elo: {
    history: (userId: string, limit = 30) =>
      request<EloPoint[]>(`${API_HOSTS.elo}/elo/history/user/${encodeURIComponent(userId)}?limit=${limit}`),
  },
  friends: {
    list: (token: string) =>
      request<{ friends: FriendEntry[]; incoming: FriendEntry[]; outgoing: FriendEntry[] }>(
        `${API_HOSTS.auth}/auth/friends`,
        { headers: authHeader(token) }
      ),
    status: (token: string, userId: string) =>
      request<FriendStatus>(`${API_HOSTS.auth}/auth/friends/status/${encodeURIComponent(userId)}`, {
        headers: authHeader(token),
      }),
    request: (token: string, userId: string) =>
      request<FriendStatus>(`${API_HOSTS.auth}/auth/friends/request`, {
        method: "POST",
        headers: authHeader(token),
        body: JSON.stringify({ userId }),
      }),
    accept: (token: string, friendshipId: string) =>
      request(`${API_HOSTS.auth}/auth/friends/${friendshipId}/accept`, { method: "POST", headers: authHeader(token) }),
    remove: (token: string, friendshipId: string) =>
      request(`${API_HOSTS.auth}/auth/friends/${friendshipId}`, { method: "DELETE", headers: authHeader(token) }),
  },
};
