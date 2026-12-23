"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { NavBar } from "@/components/NavBar";
import { HomeHero } from "@/components/HomeHero";

interface LeaderRow { rank: number; id: string; username: string; eloRating: number }

export default function Home() {
  const { token, loading } = useAuth();
  const router = useRouter();
  const [usersCount, setUsersCount] = useState<number | null>(null);
  const [matchesCount, setMatchesCount] = useState<number | null>(null);
  const [top, setTop] = useState<LeaderRow[] | null>(null);

  useEffect(() => {
    if (!loading && token) router.replace("/dashboard");
  }, [loading, token, router]);

  useEffect(() => {
    api.stats.usersCount().then((r) => setUsersCount(r.count)).catch(() => {});
    api.stats.matchesCount().then((r) => setMatchesCount(r.count)).catch(() => {});
    api.leaderboard.top(3).then(setTop).catch(() => setTop([]));
  }, []);

  if (loading || token) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-bg">
        <p className="text-text-secondary">Ачаалж байна…</p>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-bg">
      <NavBar />
      <HomeHero top={top} playHref="/register" />
      <section className="mx-auto grid max-w-4xl gap-4 px-6 pb-16 sm:grid-cols-2">
        {[
          { label: "Players", value: usersCount },
          { label: "Duels played", value: matchesCount },
        ].map((s) => (
          <div key={s.label} className="rounded-2xl border border-primary/25 bg-surface p-6 text-center">
            <p className="font-display text-4xl font-bold text-text-primary">{s.value ?? "—"}</p>
            <p className="mt-1 text-lg text-text-secondary">{s.label}</p>
          </div>
        ))}
      </section>
    </div>
  );
}
