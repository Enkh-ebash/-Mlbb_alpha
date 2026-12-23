"use client";

import { ReactNode, useEffect, useState } from "react";
import Link from "next/link";
import { useAuth } from "@/lib/auth-context";
import { api, HistoryItem, PlayerLite, PublicProfile, resolveImage } from "@/lib/api";
import { Avatar } from "./Avatar";
import { ProfileEditor } from "./ProfileEditor";
import {
  AwardIcon, CalendarIcon, PencilIcon, SwordsIcon, TargetIcon, TrendIcon, TrophyIcon,
} from "./icons";
import { LEVEL_MIN_MMR, levelColor, levelProgress } from "@/lib/rank";

interface UserStats {
  matchesPlayed: number;
  winRate: number;
  avgKills: number;
  avgDeaths: number;
  avgAssists: number;
  mvpRate: number;
}

const DEFAULT_COVERS = ["pharsa", "ling", "brody", "fredrin", "granger"];

function defaultCover(name: string): string {
  let h = 0;
  for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return `/art/${DEFAULT_COVERS[h % DEFAULT_COVERS.length]}.jpg`;
}

function Tile({ icon, tint, value, label }: { icon: ReactNode; tint: string; value: string | number; label: string }) {
  return (
    <div className="flex items-center gap-4 rounded-2xl border border-primary/25 bg-surface p-5">
      <span className={`flex h-16 w-16 shrink-0 items-center justify-center rounded-xl text-3xl text-white ${tint}`}>{icon}</span>
      <div className="min-w-0">
        <p className="truncate text-3xl font-bold text-text-primary">{value}</p>
        <p className="text-lg text-text-secondary">{label}</p>
      </div>
    </div>
  );
}

/** Profile page body, shared by /profile (own, editable) and /players/[id] (anyone's, read-only). */
export function ProfileView({ userId }: { userId: string }) {
  const { user: me } = useAuth();
  const isOwn = me?.id === userId;

  const [profile, setProfile] = useState<PublicProfile | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [stats, setStats] = useState<UserStats | null>(null);
  const [history, setHistory] = useState<HistoryItem[] | null>(null);
  const [opponents, setOpponents] = useState<Map<string, PlayerLite>>(new Map());
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    setProfile(null);
    setNotFound(false);
    setEditing(false);
    api.auth.publicProfile(userId).then(setProfile).catch(() => setNotFound(true));
    api.match.userStats(userId).then(setStats).catch(() => setStats(null));
    api.match
      .history(userId, 20)
      .then(async (h) => {
        setHistory(h);
        const ids = Array.from(new Set(h.map((x) => x.opponentId)));
        if (ids.length) {
          const list = await api.auth.lookup(ids).catch(() => []);
          setOpponents(new Map(list.map((p) => [p.id, p])));
        }
      })
      .catch(() => setHistory([]));
  }, [userId]);

  if (notFound) {
    return <p className="mx-auto max-w-4xl px-6 py-16 text-xl text-coral">Тоглогч олдсонгүй.</p>;
  }
  if (!profile) {
    return <p className="mx-auto max-w-4xl px-6 py-16 text-xl text-text-secondary">Ачаалж байна…</p>;
  }

  const { level, next, progress } = levelProgress(profile.eloRating);
  const played = stats?.matchesPlayed ?? 0;
  const dash = "—";
  const joined = new Date(profile.createdAt).toLocaleDateString("en-US", { month: "short", year: "numeric" });
  const cover = resolveImage(profile.coverUrl) ?? defaultCover(profile.username);

  return (
    <>
      {/* Cover */}
      <div className="relative h-56 overflow-hidden sm:h-64">
        <div className="absolute inset-0 bg-cover bg-center" style={{ backgroundImage: `url(${cover})` }} />
        <div className="absolute inset-0 bg-gradient-to-b from-transparent to-bg" />
        <div className="absolute right-6 top-6 rounded-full border border-primary/30 bg-bg/70 px-5 py-2 text-lg text-text-secondary backdrop-blur">
          Level <span className="ml-1 text-2xl font-bold text-primary">{level}</span>
        </div>
      </div>

      {/* relative + z-10 keeps the identity row above the absolutely-positioned cover */}
      <main className="relative z-10 mx-auto max-w-7xl px-6 pb-16">
        <div className="-mt-20 flex flex-wrap items-end gap-6">
          <Avatar
            name={profile.username}
            src={profile.avatarUrl}
            className="h-40 w-40 rounded-3xl border-4 border-bg text-7xl shadow-[0_0_40px_rgba(139,92,246,0.35)]"
          />

          <div className="min-w-0 flex-1 pb-2">
            <div className="flex flex-wrap items-center gap-4">
              <h1 className="truncate text-5xl font-bold text-text-primary">{profile.username}</h1>
              <span className="flex items-center gap-3 rounded-xl border border-primary/30 bg-surface px-4 py-2">
                <span className="flex h-9 w-9 items-center justify-center rounded-lg text-xl font-bold text-bg" style={{ backgroundColor: levelColor(level) }}>
                  {level}
                </span>
                <span className="leading-tight">
                  <span className="block text-lg font-semibold text-primary">Level {level}</span>
                  <span className="block text-sm text-text-secondary">MMR: {profile.eloRating}</span>
                </span>
              </span>
            </div>
            <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-lg text-azure">
              <span className="flex items-center gap-2"><CalendarIcon /> Joined {joined}</span>
              {profile.mlbbProfile && (
                <span className="flex items-center gap-2"><SwordsIcon /> {profile.mlbbProfile.inGameName}</span>
              )}
            </div>
          </div>

          {isOwn ? (
            <button
              onClick={() => setEditing((e) => !e)}
              className="mb-2 flex items-center gap-2 rounded-xl border border-primary/30 bg-surface px-6 py-3 text-xl text-text-primary hover:border-primary"
            >
              <PencilIcon /> {editing ? "Close" : "Edit Profile"}
            </button>
          ) : (
            me && (
              <Link
                href={`/messages?to=${profile.id}`}
                className="mb-2 rounded-xl bg-gradient-to-r from-primary to-azure px-7 py-3 text-xl font-semibold text-white hover:brightness-110"
              >
                Message
              </Link>
            )
          )}
        </div>

        {profile.bio && <p className="mt-5 max-w-3xl whitespace-pre-line text-xl text-text-primary/90">{profile.bio}</p>}

        {isOwn && editing && (
          <ProfileEditor
            profile={profile}
            mlbb={me?.mlbbProfile ?? null}
            onChanged={setProfile}
          />
        )}

        {/* Stat tiles */}
        <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
          <Tile icon={<TrophyIcon />} tint="bg-primary/30 text-primary" value={profile.eloRating} label="Elo Rating" />
          <Tile icon={<TrendIcon />} tint="bg-gradient-to-br from-emerald-500 to-emerald-700" value={stats && played ? `${Math.round(stats.winRate * 100)}%` : dash} label="Win Rate" />
          <Tile icon={<TargetIcon />} tint="bg-gradient-to-br from-sky-500 to-blue-700" value={stats && played ? `${stats.avgKills}/${stats.avgDeaths}/${stats.avgAssists}` : dash} label="Avg KDA" />
          <Tile icon={<AwardIcon />} tint="bg-gradient-to-br from-orange to-red-600" value={stats && played ? `${Math.round(stats.mvpRate * 100)}%` : dash} label="MVP Rate" />
          <Tile icon={<SwordsIcon />} tint="bg-gradient-to-br from-primary to-violet-700" value={stats ? played : dash} label="Matches" />
        </div>

        {/* Match history */}
        <section className="mt-8 rounded-2xl border border-primary/25 bg-surface p-6 sm:p-8">
          <h2 className="text-2xl font-bold text-text-primary">Match History</h2>
          {history === null && <p className="mt-4 text-lg text-text-secondary">Ачаалж байна…</p>}
          {history?.length === 0 && <p className="mt-4 text-lg text-text-secondary">Одоогоор дууссан тоглолт алга.</p>}
          <ul className="mt-4 space-y-3">
            {history?.map((h) => {
              const opp = opponents.get(h.opponentId);
              return (
                <li key={h.id} className="flex flex-wrap items-center gap-4 rounded-xl border border-white/5 bg-bg/50 px-4 py-3">
                  <span className={`w-20 rounded-lg px-3 py-1 text-center text-lg font-bold ${h.won ? "bg-teal/20 text-teal" : "bg-coral/20 text-coral"}`}>
                    {h.won ? "WIN" : "LOSS"}
                  </span>
                  <Link href={`/players/${h.opponentId}`} className="flex min-w-0 flex-1 items-center gap-3 hover:text-primary">
                    <Avatar name={opp?.username ?? "?"} src={opp?.avatarUrl} className="h-9 w-9 rounded-lg" />
                    <span className="truncate text-xl text-text-primary">vs {opp?.username ?? "Unknown"}</span>
                  </Link>
                  {h.kills !== null && (
                    <span className="text-lg text-text-secondary">{h.kills}/{h.deaths}/{h.assists}</span>
                  )}
                  {h.isMvp && <span className="rounded-md bg-gold/20 px-2 py-0.5 text-base text-gold">MVP</span>}
                  <span className="text-lg text-text-secondary">{new Date(h.playedAt).toLocaleDateString("en-US", { month: "short", day: "numeric" })}</span>
                </li>
              );
            })}
          </ul>
        </section>

        {/* Level progression */}
        <section className="mt-8 rounded-2xl border border-primary/25 bg-surface p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="flex items-center gap-3 text-2xl font-bold text-text-primary">
              <span className="text-orange" aria-hidden="true">🔥</span> Level Progression
            </h2>
            <p className="text-lg text-text-secondary">{next ? `${next - profile.eloRating} MMR to Level ${level + 1}` : "Max level reached"}</p>
          </div>
          <ol className="mt-6 flex flex-wrap gap-4">
            {LEVEL_MIN_MMR.map((min, i) => {
              const n = i + 1;
              const reached = n <= level;
              const current = n === level;
              const c = levelColor(n);
              return (
                <li key={n} className="flex w-20 flex-col items-center gap-2" aria-current={current ? "step" : undefined}>
                  <span
                    title={`${min}+ MMR`}
                    className={`flex h-20 w-20 items-center justify-center rounded-xl text-3xl font-bold ${current ? "ring-2 ring-azure" : ""}`}
                    style={reached ? { backgroundColor: `${c}33`, color: c } : { backgroundColor: "rgba(255,255,255,0.05)", color: "#9B97B5" }}
                  >
                    {n}
                  </span>
                  <span className="text-base" style={{ color: reached ? c : "#9B97B5" }}>Lv {n}</span>
                </li>
              );
            })}
          </ol>
          <div className="mt-6 h-2.5 overflow-hidden rounded-full bg-white/10" role="progressbar" aria-label="Level progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(progress * 100)}>
            <div className="h-full rounded-full bg-gradient-to-r from-primary to-azure transition-[width] duration-700" style={{ width: `${Math.round(progress * 100)}%` }} />
          </div>
        </section>
      </main>
    </>
  );
}
