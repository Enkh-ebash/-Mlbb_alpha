const MATCH_SERVICE_URL = process.env.MATCH_SERVICE_URL || "http://match-service:4004";
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY ?? "";

const headers = { "Content-Type": "application/json", "x-internal-key": INTERNAL_API_KEY };

/** Idempotent on the match-service side, so it is safe to call repeatedly for the same matchId. */
export async function createMatchOnMatchService(params: {
  matchId: string;
  playerAId: string;
  playerBId: string;
}): Promise<void> {
  const res = await fetch(`${MATCH_SERVICE_URL}/internal/matches`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      matchId: params.matchId,
      playerAId: params.playerAId,
      playerBId: params.playerBId,
      matchType: "SOLO_1V1",
    }),
  });

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`match-service responded ${res.status}: ${body}`);
  }
}

/** Returns the match status, or null if the match does not exist. Throws if match-service is unreachable. */
export async function fetchMatchStatus(matchId: string): Promise<string | null> {
  const res = await fetch(`${MATCH_SERVICE_URL}/internal/matches/${matchId}/status`, { headers });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`match-service responded ${res.status}`);
  const data = (await res.json()) as { status: string };
  return data.status;
}
