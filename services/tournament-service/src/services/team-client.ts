const TEAM_SERVICE_URL = process.env.TEAM_SERVICE_URL || "http://team-service:4006";

export interface TeamInfo {
  id: string;
  name: string;
  tag: string;
  captainUserId: string;
  eloRating: number;
  members: { userId: string; status: "STARTER" | "SUBSTITUTE" }[];
}

/** null = team does not exist. Throws if team-service is unreachable. */
export async function fetchTeam(teamId: string): Promise<TeamInfo | null> {
  const res = await fetch(`${TEAM_SERVICE_URL}/teams/${encodeURIComponent(teamId)}`);
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`team-service responded ${res.status}`);
  return (await res.json()) as TeamInfo;
}
