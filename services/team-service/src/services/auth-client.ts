const AUTH_SERVICE_URL = process.env.AUTH_SERVICE_URL || "http://auth-service:4001";
const INTERNAL_API_KEY = process.env.INTERNAL_API_KEY ?? "";

/** true = exists, false = does not exist. Throws if auth-service is unreachable. */
export async function userExists(userId: string): Promise<boolean> {
  const res = await fetch(`${AUTH_SERVICE_URL}/internal/users/${encodeURIComponent(userId)}`, {
    headers: { "x-internal-key": INTERNAL_API_KEY },
  });
  if (res.status === 404) return false;
  if (!res.ok) throw new Error(`auth-service responded ${res.status}`);
  return true;
}
