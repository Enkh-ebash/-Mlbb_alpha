"use client";

import { useEffect, useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api, ApiError } from "@/lib/api";
import { NavBar } from "@/components/NavBar";
import { Field } from "@/components/Field";
import { Button } from "@/components/Button";
import { LevelBadge } from "@/components/LevelBadge";
import { LEVEL_MIN_MMR, levelColor, levelProgress } from "@/lib/rank";

interface UserStats {
  matchesPlayed: number;
  wins: number;
  losses: number;
  winRate: number;
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  mvpRate: number;
}

const ROLE_LABEL: Record<string, string> = { ADMIN: "Админ", MODERATOR: "Модератор", PLAYER: "Тоглогч" };

function WinRing({ rate, empty }: { rate: number; empty: boolean }) {
  const deg = Math.round(rate * 360);
  return (
    <div
      className="relative flex h-28 w-28 items-center justify-center rounded-full"
      style={{ background: empty ? "rgba(255,255,255,0.08)" : `conic-gradient(#3DDC97 ${deg}deg, rgba(255,255,255,0.08) 0)` }}
      role="img"
      aria-label={empty ? "Win rate мэдээлэлгүй" : `Win rate ${Math.round(rate * 100)}%`}
    >
      <div className="flex h-[5.5rem] w-[5.5rem] items-center justify-center rounded-full bg-surface font-display text-2xl font-bold text-text-primary">
        {empty ? "—" : `${Math.round(rate * 100)}%`}
      </div>
    </div>
  );
}

export default function ProfilePage() {
  const { token, user, loading, refreshUser } = useAuth();
  const router = useRouter();
  const [stats, setStats] = useState<UserStats | null>(null);

  const [editing, setEditing] = useState(false);
  const [mlbbId, setMlbbId] = useState("");
  const [zoneId, setZoneId] = useState("");
  const [ign, setIgn] = useState("");
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !token) router.replace("/login");
  }, [loading, token, router]);

  useEffect(() => {
    if (user) api.match.userStats(user.id).then(setStats).catch(() => setStats(null));
  }, [user]);

  if (loading || !user) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-bg">
        <p className="text-text-secondary">Ачаалж байна…</p>
      </main>
    );
  }

  const { level, next, progress } = levelProgress(user.eloRating);
  const color = levelColor(level);
  const played = stats?.matchesPlayed ?? 0;
  const wlTotal = stats ? Math.max(1, stats.wins + stats.losses) : 1;

  function startEdit() {
    setMlbbId(user!.mlbbProfile?.mlbbId ?? "");
    setZoneId(user!.mlbbProfile?.zoneId ?? "");
    setIgn(user!.mlbbProfile?.inGameName ?? "");
    setFormError(null);
    setEditing(true);
  }

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setSaving(true);
    setFormError(null);
    try {
      await api.auth.linkMlbb(token, { mlbbId: mlbbId.trim(), zoneId: zoneId.trim(), inGameName: ign.trim() });
      await refreshUser();
      setEditing(false);
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : "Хадгалж чадсангүй.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="min-h-screen bg-bg">
      <NavBar />
      <main className="mx-auto max-w-6xl space-y-6 px-6 py-8">
        {/* Hero */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary via-magenta to-[#5B21B6] p-8 sm:p-10">
          <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-white/15 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 left-1/3 h-64 w-64 rounded-full bg-[#5B21B6]/60 blur-3xl" />
          <div className="relative flex flex-wrap items-center gap-6">
            <LevelBadge mmr={user.eloRating} size="xl" />
            <div className="min-w-0 flex-1">
              <h1 className="truncate font-display text-3xl font-bold text-white sm:text-4xl">{user.username}</h1>
              <div className="mt-3 flex flex-wrap gap-2 text-sm">
                <span className="rounded-full bg-black/25 px-3 py-1 text-white">{ROLE_LABEL[user.role] ?? user.role}</span>
                <span className="rounded-full bg-black/25 px-3 py-1 text-white">Level {level}</span>
                {user.mlbbProfile && (
                  <span className="rounded-full bg-black/25 px-3 py-1 text-white">{user.mlbbProfile.inGameName}</span>
                )}
              </div>
            </div>
            <div className="text-right">
              <p className="font-display text-5xl font-bold text-white">{user.eloRating}</p>
              <p className="text-sm text-white/80">MMR</p>
            </div>
          </div>

          <div className="relative mt-8">
            <div className="mb-2 flex justify-between text-sm text-white/85">
              <span>Level {level}</span>
              <span>{next ? `Level ${level + 1} хүртэл ${next - user.eloRating} MMR` : "Дээд level"}</span>
            </div>
            <div className="h-3 overflow-hidden rounded-full bg-black/30" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
              <div className="h-full rounded-full bg-white transition-[width] duration-700" style={{ width: `${Math.round(progress * 100)}%` }} />
            </div>
          </div>

          <div className="relative mt-6 max-w-[12rem]">
            <Link href="/matchmaking">
              <Button className="!bg-bg !text-white hover:!bg-bg/80">Тоглох</Button>
            </Link>
          </div>
        </section>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Stats */}
          <section className="space-y-6 lg:col-span-2">
            <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
              <div className="flex items-center gap-5 rounded-2xl border border-white/10 bg-surface/80 p-5">
                <WinRing rate={stats?.winRate ?? 0} empty={!stats || played === 0} />
                <div>
                  <p className="font-display text-lg font-bold text-text-primary">Win rate</p>
                  <p className="text-sm text-text-secondary">{played} тоглолт</p>
                </div>
              </div>
              <div className="rounded-2xl border border-white/10 bg-surface/80 p-5">
                <p className="font-display text-lg font-bold text-text-primary">Ялалт / Ялагдал</p>
                <div className="mt-4 flex h-3 overflow-hidden rounded-full bg-white/10">
                  <div className="bg-teal" style={{ width: `${stats ? (stats.wins / wlTotal) * 100 : 0}%` }} />
                  <div className="bg-coral" style={{ width: `${stats ? (stats.losses / wlTotal) * 100 : 0}%` }} />
                </div>
                <div className="mt-3 flex justify-between text-sm">
                  <span className="text-teal">{stats?.wins ?? "—"} ялалт</span>
                  <span className="text-coral">{stats?.losses ?? "—"} ялагдал</span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-4">
              {[
                { label: "Дундаж K", value: stats?.avgKills, c: "text-teal" },
                { label: "Дундаж D", value: stats?.avgDeaths, c: "text-coral" },
                { label: "Дундаж A", value: stats?.avgAssists, c: "text-gold" },
              ].map((k) => (
                <div key={k.label} className="rounded-2xl border border-white/10 bg-surface/80 p-5 text-center">
                  <p className={`font-display text-3xl font-bold ${k.c}`}>{k.value ?? "—"}</p>
                  <p className="mt-1 text-sm text-text-secondary">{k.label}</p>
                </div>
              ))}
            </div>

            <div className="rounded-2xl border border-white/10 bg-surface/80 p-5">
              <div className="flex items-center justify-between">
                <p className="font-display text-lg font-bold text-text-primary">MVP</p>
                <p className="font-display text-xl font-bold text-gold">{stats ? `${Math.round(stats.mvpRate * 100)}%` : "—"}</p>
              </div>
              {played === 0 && (
                <p className="mt-2 text-sm text-text-secondary">Эхний тоглолтоо хийвэл статистик энд харагдана.</p>
              )}
            </div>
          </section>

          {/* Side column */}
          <aside className="space-y-6">
            <div className="rounded-2xl border border-white/10 bg-surface/80 p-5">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-lg font-bold text-text-primary">MLBB аккаунт</h2>
                {!editing && (
                  <button onClick={startEdit} className="text-sm text-magenta hover:underline">
                    {user.mlbbProfile ? "Засах" : "Холбох"}
                  </button>
                )}
              </div>

              {editing ? (
                <form onSubmit={handleSave} className="mt-4 space-y-3">
                  <Field id="ign" label="Тоглоомын нэр" required maxLength={32} value={ign} onChange={(e) => setIgn(e.target.value)} />
                  <div className="grid grid-cols-2 gap-3">
                    <Field id="mlbb-id" label="MLBB ID" required inputMode="numeric" pattern="\d{5,15}" title="5–15 тоо" value={mlbbId} onChange={(e) => setMlbbId(e.target.value)} />
                    <Field id="zone-id" label="Zone ID" required inputMode="numeric" pattern="\d{3,8}" title="3–8 тоо" value={zoneId} onChange={(e) => setZoneId(e.target.value)} />
                  </div>
                  {formError && <p className="text-sm text-coral">{formError}</p>}
                  <div className="flex gap-2">
                    <Button type="submit" loading={saving}>Хадгалах</Button>
                    <Button type="button" variant="outline" onClick={() => setEditing(false)}>Болих</Button>
                  </div>
                </form>
              ) : user.mlbbProfile ? (
                <dl className="mt-4 space-y-2 text-sm">
                  <div className="flex justify-between"><dt className="text-text-secondary">Нэр</dt><dd className="text-text-primary">{user.mlbbProfile.inGameName}</dd></div>
                  <div className="flex justify-between"><dt className="text-text-secondary">ID</dt><dd className="text-text-primary">{user.mlbbProfile.mlbbId}</dd></div>
                  <div className="flex justify-between"><dt className="text-text-secondary">Zone</dt><dd className="text-text-primary">{user.mlbbProfile.zoneId}</dd></div>
                </dl>
              ) : (
                <p className="mt-3 text-sm text-text-secondary">MLBB аккаунтаа холбоогүй байна. Холбосноор өрсөлдөгч таныг тоглоомд олно.</p>
              )}
            </div>

            <div className="rounded-2xl border border-white/10 bg-surface/80 p-5">
              <h2 className="font-display text-lg font-bold text-text-primary">Level шат</h2>
              <ol className="mt-4 grid grid-cols-5 gap-2">
                {LEVEL_MIN_MMR.map((min, i) => {
                  const n = i + 1;
                  const reached = n <= level;
                  return (
                    <li
                      key={n}
                      title={`Level ${n} · ${min}+ MMR`}
                      className={`flex h-10 items-center justify-center rounded-lg font-display text-sm font-bold ${n === level ? "ring-2 ring-white" : ""}`}
                      style={reached ? { backgroundColor: levelColor(n), color: "#0F0B1F" } : { backgroundColor: "rgba(255,255,255,0.06)", color: "#A89CC8" }}
                    >
                      {n}
                    </li>
                  );
                })}
              </ol>
              <p className="mt-3 text-xs" style={{ color }}>
                Одоогийн түвшин: Level {level}
              </p>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
}
