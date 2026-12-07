const ELO_SERVICE_URL = process.env.ELO_SERVICE_URL || "http://elo-service:4003";
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY ?? "";

interface PlayerStatInput {
  userId: string;
  kills: number;
  deaths: number;
  assists: number;
  isMvp: boolean;
}

/**
 * Returns true only if elo-service confirmed the result (200). elo-service is
 * idempotent per matchId, so callers may safely retry on false.
 */
export async function notifyEloService(params: {
  matchId: string;
  matchType: string;
  winnerId: string;
  playerAId: string;
  playerBId: string;
  stats: PlayerStatInput[];
}): Promise<boolean> {
  try {
    const res = await fetch(`${ELO_SERVICE_URL}/internal/apply-result`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-internal-key": INTERNAL_API_KEY },
      body: JSON.stringify(params),
    });
    if (!res.ok) {
      console.warn(`match-service: elo-service responded with status ${res.status}`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("match-service: could not reach elo-service to apply result:", err);
    return false;
  }
}
