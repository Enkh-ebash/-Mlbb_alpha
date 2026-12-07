const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || "http://auth-service:4001";
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY ?? "";

export interface UserSummary {
  id: string;
  username: string;
  inGameName: string | null;
  eloRating: number;
}

/** Best-effort username lookup for the admin screen; returns {} if auth-service is unreachable. */
export async function lookupUsers(ids: string[]): Promise<Record<string, UserSummary>> {
  const unique = Array.from(new Set(ids)).filter(Boolean);
  if (unique.length === 0) return {};
  try {
    const res = await fetch(`${AUTH_SERVICE_URL}/internal/users-lookup?ids=${encodeURIComponent(unique.join(","))}`, {
      headers: { "x-internal-key": INTERNAL_API_KEY },
    });
    if (!res.ok) return {};
    const list = (await res.json()) as UserSummary[];
    return Object.fromEntries(list.map((u) => [u.id, u]));
  } catch {
    return {};
  }
}
