const HERO_SERVICE_URL = process.env.HERO_SERVICE_URL || "http://hero-service:4005";
const CACHE_MS = 5 * 60_000;

export interface HeroLite {
  id: string;
  name: string;
  imageUrl: string | null;
}

let cache: { at: number; heroes: HeroLite[] } | null = null;

/** Hero list from hero-service (cached). Throws if hero-service is unreachable and nothing is cached. */
export async function fetchHeroes(): Promise<HeroLite[]> {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.heroes;
  try {
    const res = await fetch(`${HERO_SERVICE_URL}/heroes`);
    if (!res.ok) throw new Error(`hero-service responded ${res.status}`);
    const raw = (await res.json()) as HeroLite[];
    const heroes = raw.map((h) => ({ id: h.id, name: h.name, imageUrl: h.imageUrl ?? null }));
    cache = { at: Date.now(), heroes };
    return heroes;
  } catch (err) {
    if (cache) return cache.heroes; // stale is better than blocking a live lobby
    throw err;
  }
}
