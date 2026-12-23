import Link from "next/link";
import { ArtBackground } from "./ArtBackground";
import { Podium } from "./Podium";
import { SwordsIcon, TrophyIcon } from "./icons";

interface Row { rank: number; id: string; username: string; eloRating: number }

/** Shared hero for the landing page (logged out) and the dashboard (logged in). */
export function HomeHero({ top, playHref }: { top: Row[] | null; playHref: string }) {
  return (
    <section className="relative overflow-hidden">
      <ArtBackground />
      <div className="relative z-10 mx-auto max-w-7xl px-6 pb-20 pt-14 text-center">
        <h1 className="bg-gradient-to-r from-azure to-primary bg-clip-text font-display text-6xl font-bold uppercase tracking-wide text-transparent sm:text-7xl">
          Champion Reader
        </h1>
        <p className="mx-auto mt-6 max-w-3xl text-2xl leading-relaxed text-text-primary/90">
          Compete against thousands of players and prove your skills. Ranked matches, leaderboards,
          at the highest level of MLBB esports.
        </p>

        <div className="mt-10 flex flex-wrap items-center justify-center gap-4">
          <Link
            href={playHref}
            className="flex items-center gap-3 rounded-2xl bg-gradient-to-r from-primary to-azure px-9 py-4 text-2xl font-semibold text-white hover:brightness-110"
          >
            <SwordsIcon /> Play
          </Link>
          <Link
            href="/leaderboard"
            className="flex items-center gap-3 rounded-2xl border border-primary/30 bg-surface/80 px-9 py-4 text-2xl font-semibold text-primary hover:border-primary"
          >
            <TrophyIcon /> Rank Table
          </Link>
        </div>

        <div className="mt-16 min-h-[14rem]">
          {top === null && <p className="text-lg text-text-secondary">Ачаалж байна…</p>}
          {top && top.length === 0 && <p className="text-lg text-text-secondary">Одоогоор тоглогч алга — эхний болоорой.</p>}
          {top && top.length > 0 && <Podium players={top} />}
        </div>
      </div>
    </section>
  );
}
