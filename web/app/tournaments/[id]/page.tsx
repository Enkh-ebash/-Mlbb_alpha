"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api, ApiError, TournamentDetail } from "@/lib/api";
import { STATUS_COLOR, STATUS_LABEL } from "@/lib/tournament-ui";
import { NavBar } from "@/components/NavBar";
import { Button } from "@/components/Button";

interface MyTeam {
  id: string;
  name: string;
  tag: string;
}

function roundName(round: number, total: number): string {
  if (round === total) return "Финал";
  if (round === total - 1) return "Хагас финал";
  return `${round}-р шат`;
}

export default function TournamentDetailPage() {
  const { id } = useParams<{ id: string }>();
  const { token, user, loading } = useAuth();
  const router = useRouter();

  const [t, setT] = useState<TournamentDetail | null>(null);
  const [myTeam, setMyTeam] = useState<MyTeam | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isStaff = user?.role === "ADMIN" || user?.role === "MODERATOR";

  useEffect(() => {
    if (!loading && !token) router.replace("/login");
  }, [loading, token, router]);

  const load = useCallback(() => {
    api.tournament
      .get(id)
      .then(setT)
      .catch(() => setError("Тэмцээн олдсонгүй."));
  }, [id]);

  useEffect(load, [load]);

  // The captain's own team, if any (a player can only be captain of the team they are in).
  useEffect(() => {
    if (!user) return;
    api.team
      .list()
      .then((teams) => setMyTeam(teams.find((x) => x.captainUserId === user.id) ?? null))
      .catch(() => setMyTeam(null));
  }, [user]);

  const names = useMemo(() => {
    const m = new Map<string, string>();
    t?.registrations.forEach((r) => m.set(r.teamId, `${r.teamName} [${r.teamTag}]`));
    return m;
  }, [t]);

  const rounds = useMemo(() => {
    const byRound = new Map<number, TournamentDetail["matches"]>();
    t?.matches.forEach((m) => byRound.set(m.round, [...(byRound.get(m.round) ?? []), m]));
    return Array.from(byRound.entries()).sort((a, b) => a[0] - b[0]);
  }, [t]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Үйлдэл амжилтгүй боллоо.");
    } finally {
      setBusy(false);
    }
  }

  if (!t) {
    return (
      <div className="min-h-screen bg-bg">
        <NavBar />
        <main className="mx-auto max-w-4xl px-6 py-10">
          <p className={error ? "text-coral" : "text-text-secondary"}>{error ?? "Ачаалж байна…"}</p>
        </main>
      </div>
    );
  }

  const registered = myTeam ? t.registrations.some((r) => r.teamId === myTeam.id) : false;
  const canRegister = t.status === "REGISTRATION" && myTeam && !registered && t.registrations.length < t.maxTeams;
  const champion = t.championTeamId ? names.get(t.championTeamId) : null;

  return (
    <div className="min-h-screen bg-bg">
      <NavBar />
      <main className="mx-auto max-w-6xl px-6 py-10">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="font-display text-3xl font-bold text-text-primary">{t.name}</h1>
            {t.description && <p className="mt-2 max-w-xl text-text-secondary">{t.description}</p>}
          </div>
          <span className={`rounded-full border px-3 py-1 text-xs ${STATUS_COLOR[t.status]}`}>{STATUS_LABEL[t.status]}</span>
        </div>

        {error && <p className="mt-4 text-sm text-coral">{error}</p>}
        {champion && (
          <p className="mt-6 rounded-2xl border border-gold/40 bg-surface p-5 font-display text-gold">
            Аварга: {champion}
          </p>
        )}

        <section className="mt-8 flex flex-wrap items-center gap-3">
          {canRegister && myTeam && (
            <div className="max-w-xs">
              <Button loading={busy} onClick={() => token && run(() => api.tournament.register(token, t.id, myTeam.id))}>
                {myTeam.name}-ыг бүртгүүлэх
              </Button>
            </div>
          )}
          {registered && <p className="text-sm text-teal">Таны баг бүртгэгдсэн.</p>}
          {t.status === "REGISTRATION" && !myTeam && (
            <p className="text-sm text-text-secondary">Бүртгүүлэхийн тулд багийн ахлагч байх шаардлагатай.</p>
          )}
          {isStaff && t.status === "REGISTRATION" && (
            <div className="max-w-xs">
              <Button
                variant="outline"
                loading={busy}
                disabled={t.registrations.length < 2}
                onClick={() => token && run(() => api.tournament.start(token, t.id))}
              >
                Бүртгэл хааж, шатлал үүсгэх
              </Button>
            </div>
          )}
          {isStaff && (t.status === "REGISTRATION" || t.status === "ONGOING") && (
            <button
              disabled={busy}
              onClick={() => {
                if (token && window.confirm("Тэмцээнийг цуцлах уу?")) run(() => api.tournament.cancel(token, t.id));
              }}
              className="rounded-lg border border-white/15 px-3 py-2 text-sm text-text-secondary hover:border-coral hover:text-coral"
            >
              Цуцлах
            </button>
          )}
        </section>

        {rounds.length === 0 ? (
          <section className="mt-10">
            <h2 className="font-display text-xl font-bold text-text-primary">
              Бүртгэгдсэн багууд ({t.registrations.length} / {t.maxTeams})
            </h2>
            <ul className="mt-4 space-y-2">
              {t.registrations.length === 0 && <li className="text-text-secondary">Одоогоор баг бүртгүүлээгүй.</li>}
              {t.registrations.map((r) => (
                <li key={r.id} className="rounded-xl border border-white/10 bg-surface px-4 py-3 text-text-primary">
                  {r.teamName} <span className="text-text-secondary">[{r.teamTag}]</span>
                </li>
              ))}
            </ul>
          </section>
        ) : (
          <section className="mt-10 overflow-x-auto pb-4">
            <div className="flex min-w-max gap-8">
              {rounds.map(([round, matches]) => (
                <div key={round} className="flex w-64 flex-col justify-around gap-4">
                  <h2 className="font-display text-sm text-text-secondary">{roundName(round, rounds.length)}</h2>
                  {matches.map((m) => (
                    <div key={m.id} className="rounded-xl border border-white/10 bg-surface p-3">
                      {[m.teamAId, m.teamBId].map((teamId, i) => {
                        const won = teamId && m.winnerTeamId === teamId;
                        const lost = teamId && m.winnerTeamId && m.winnerTeamId !== teamId;
                        return (
                          <div key={i} className="flex items-center justify-between gap-2 py-1">
                            <span className={`truncate text-sm ${won ? "font-bold text-teal" : lost ? "text-text-secondary line-through" : "text-text-primary"}`}>
                              {teamId ? names.get(teamId) ?? "—" : m.isBye ? "Чөлөө (bye)" : "Хүлээгдэж байна"}
                            </span>
                            {isStaff && t.status === "ONGOING" && teamId && !m.winnerTeamId && m.teamAId && m.teamBId && (
                              <button
                                disabled={busy}
                                onClick={() => token && run(() => api.tournament.reportResult(token, t.id, m.id, teamId))}
                                className="rounded-md border border-white/15 px-2 py-0.5 text-xs text-text-primary hover:border-teal hover:text-teal"
                              >
                                Ялсан
                              </button>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
