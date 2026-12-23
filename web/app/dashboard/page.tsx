"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api } from "@/lib/api";
import { NavBar } from "@/components/NavBar";
import { HomeHero } from "@/components/HomeHero";
import { LevelBadge } from "@/components/LevelBadge";

interface LeaderRow { rank: number; id: string; username: string; eloRating: number }

export default function DashboardPage() {
  const { token, user, loading } = useAuth();
  const router = useRouter();
  const [top, setTop] = useState<LeaderRow[] | null>(null);

  useEffect(() => {
    if (!loading && !token) router.replace("/login");
  }, [loading, token, router]);

  useEffect(() => {
    api.leaderboard.top(3).then(setTop).catch(() => setTop([]));
  }, []);

  if (loading || !user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-bg">
        <p className="text-text-secondary">Ачаалж байна…</p>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-bg">
      <NavBar />
      <HomeHero top={top} playHref="/matchmaking" />
      <section className="mx-auto max-w-3xl px-6 pb-16">
        <div className="flex items-center justify-between rounded-2xl border border-primary/25 bg-surface p-6">
          <div className="flex items-center gap-4">
            <LevelBadge mmr={user.eloRating} size="lg" />
            <div>
              <p className="text-2xl font-bold text-text-primary">{user.username}</p>
              <p className="text-lg text-text-secondary">{user.eloRating} MMR</p>
            </div>
          </div>
          <Link href="/profile" className="rounded-xl border border-primary/30 px-5 py-2.5 text-lg text-primary hover:border-primary">
            View profile
          </Link>
        </div>
      </section>
    </div>
  );
}
