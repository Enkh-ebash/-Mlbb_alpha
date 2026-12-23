import Link from "next/link";

interface PodiumPlayer {
  rank: number;
  id: string;
  username: string;
  eloRating: number;
}

const STYLE: Record<number, { tile: string; glow: string; text: string; icon: string; size: string }> = {
  1: { tile: "from-amber-500/90 to-amber-700/50", glow: "shadow-[0_0_60px_rgba(245,158,11,0.35)]", text: "text-gold", icon: "👑", size: "h-40 w-52" },
  2: { tile: "from-primary/90 to-primary/30", glow: "shadow-[0_0_50px_rgba(139,92,246,0.35)]", text: "text-primary", icon: "🥈", size: "h-32 w-44" },
  3: { tile: "from-orange/90 to-orange/30", glow: "shadow-[0_0_50px_rgba(249,115,22,0.3)]", text: "text-orange", icon: "🥉", size: "h-28 w-36" },
};

/** Top-3 podium: #2 left, #1 centre, #3 right. Renders only the places that exist. */
export function Podium({ players }: { players: PodiumPlayer[] }) {
  const ordered = [2, 1, 3].map((r) => players.find((p) => p.rank === r)).filter(Boolean) as PodiumPlayer[];

  return (
    <div className="flex flex-wrap items-end justify-center gap-5">
      {ordered.map((p) => {
        const s = STYLE[p.rank];
        return (
          <div key={p.id} className="flex flex-col items-center">
            <div className={`flex ${s.size} items-center justify-center rounded-3xl bg-gradient-to-b ${s.tile} ${s.glow} text-6xl`}>
              <span aria-hidden="true">{s.icon}</span>
            </div>
            <Link href={`/players/${p.id}`} className="-mt-4 min-w-[11rem] rounded-2xl border border-primary/25 bg-surface px-6 py-4 text-center hover:border-primary">
              <p className="truncate text-xl font-bold text-text-primary">{p.username}</p>
              <p className={`text-lg ${s.text}`}>
                #{p.rank} · {p.eloRating} MMR
              </p>
            </Link>
          </div>
        );
      })}
    </div>
  );
}
