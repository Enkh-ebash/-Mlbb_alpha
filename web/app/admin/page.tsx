"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api, ApiError, type PendingPlayer, type PendingResult } from "@/lib/api";
import { NavBar } from "@/components/NavBar";

function label(p: PendingPlayer) {
  return p.username ?? `${p.id.slice(0, 8)}…`;
}

/**
 * Tolerates an older match-service that still returns `playerAId/playerBId`
 * instead of `playerA/playerB`, and a missing `votes` array, so the page never crashes.
 */
function normalize(raw: PendingResult): PendingResult {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const m = (raw?.match ?? {}) as any;
  const mk = (obj: PendingPlayer | undefined, id: string | undefined): PendingPlayer =>
    obj ?? { id: id ?? "unknown", username: null, inGameName: null, eloRating: null };
  return {
    ...raw,
    votes: Array.isArray(raw.votes) ? raw.votes : Array.isArray(m.votes) ? m.votes : [],
    agreed: raw.agreed ?? false,
    reason: raw.reason ?? "PLAYERS_DISAGREE",
    match: { ...m, playerA: mk(m.playerA, m.playerAId), playerB: mk(m.playerB, m.playerBId) },
  };
}

function winnerLabel(r: PendingResult, winnerId: string) {
  if (winnerId === r.match.playerA.id) return `A · ${label(r.match.playerA)}`;
  if (winnerId === r.match.playerB.id) return `B · ${label(r.match.playerB)}`;
  return winnerId;
}

export default function AdminPage() {
  const { token, user, loading } = useAuth();
  const router = useRouter();

  const [items, setItems] = useState<PendingResult[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const isStaff = user?.role === "ADMIN" || user?.role === "MODERATOR";

  useEffect(() => {
    if (loading) return;
    if (!token) router.replace("/login");
    else if (user && !isStaff) router.replace("/dashboard");
  }, [loading, token, user, isStaff, router]);

  const load = useCallback(async () => {
    if (!token) return;
    try {
      setItems((await api.admin.pending(token)).map(normalize));
      setError(null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Жагсаалт ачаалж чадсангүй.");
    }
  }, [token]);

  useEffect(() => {
    if (!token || !isStaff) return;
    void load();
    const t = setInterval(() => void load(), 15000);
    return () => clearInterval(t);
  }, [token, isStaff, load]);

  async function decide(r: PendingResult, decision: "APPROVED" | "REJECTED", winnerId?: string) {
    if (!token) return;
    if (decision === "REJECTED" && !window.confirm("Энэ тоглолтыг цуцлах уу? Elo өөрчлөгдөхгүй.")) return;
    if (decision === "APPROVED" && !window.confirm(`Ялагч: ${winnerLabel(r, winnerId!)}. Баталгаажуулж Elo шинэчлэх үү?`)) return;

    setBusyId(r.id);
    setError(null);
    try {
      await api.admin.review(token, r.id, { decision, winnerId, notes: notes[r.id]?.trim() || undefined });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Шийдвэр хадгалж чадсангүй.");
    } finally {
      setBusyId(null);
    }
  }

  if (loading || !user || !isStaff) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-bg">
        <p className="text-text-secondary">Ачаалж байна…</p>
      </main>
    );
  }

  return (
    <div className="min-h-screen bg-bg">
      <NavBar />
      <main className="mx-auto max-w-4xl px-6 py-10">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-3xl font-bold text-text-primary">Admin · Хүлээгдэж буй үр дүн</h1>
            <p className="mt-2 text-text-secondary">
              Тоглогчид зөрсөн (эсвэл admin-ын батлалт шаардлагатай) тоглолтууд.
            </p>
          </div>
          <button
            onClick={() => void load()}
            className="rounded-lg border border-white/15 px-3 py-1.5 text-sm text-text-primary hover:border-teal"
          >
            Шинэчлэх
          </button>
        </div>

        {error && <p className="mt-4 text-sm text-coral">{error}</p>}
        {items === null && !error && <p className="mt-8 text-text-secondary">Ачаалж байна…</p>}
        {items?.length === 0 && (
          <p className="mt-8 rounded-2xl border border-white/10 bg-surface p-8 text-center text-text-secondary">
            Шалгах тоглолт алга ✔
          </p>
        )}

        <div className="mt-8 space-y-6">
          {items?.map((r) => {
            const busy = busyId === r.id;
            const a = r.match.playerA;
            const b = r.match.playerB;
            const agreedWinner = r.agreed ? r.votes[0]?.winnerId : undefined;

            return (
              <section key={r.id} className="rounded-2xl border border-white/10 bg-surface p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      r.reason === "PLAYERS_DISAGREE" ? "bg-coral/20 text-coral" : "bg-teal/20 text-teal"
                    }`}
                  >
                    {r.reason === "PLAYERS_DISAGREE" ? "Тоглогчид зөрсөн" : "Admin-ын батлалт шаардлагатай"}
                  </span>
                  <span className="font-mono text-xs text-text-secondary">
                    {new Date(r.submittedAt).toLocaleString()} · {r.matchId.slice(0, 8)}…
                  </span>
                </div>

                <div className="mt-4 grid grid-cols-2 gap-4 text-center">
                  {[
                    { tag: "A", p: a },
                    { tag: "B", p: b },
                  ].map(({ tag, p }) => (
                    <div key={tag} className="rounded-xl bg-bg p-3">
                      <p className="text-xs text-text-secondary">Тоглогч {tag}</p>
                      <p className="font-display text-lg font-bold text-text-primary">{label(p)}</p>
                      <p className="text-xs text-text-secondary">
                        {p.inGameName ?? "—"} · Elo {p.eloRating ?? "—"}
                      </p>
                    </div>
                  ))}
                </div>

                <p className="mt-4 text-sm text-text-secondary">
                  Room code: <span className="font-mono text-text-primary">{r.match.roomCode ?? "—"}</span>
                </p>

                <table className="mt-4 w-full text-left text-sm">
                  <thead>
                    <tr className="text-text-secondary">
                      <th className="py-1 font-normal">Хэн илгээсэн</th>
                      <th className="py-1 font-normal">Ялагч гэж тэмдэглэсэн</th>
                      <th className="py-1 font-normal">K/D/A</th>
                      <th className="py-1 font-normal">MVP</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.votes.map((v) => (
                      <tr key={v.userId} className="border-t border-white/5 text-text-primary">
                        <td className="py-2">{winnerLabel(r, v.userId).replace(/^[AB] · /, "")}</td>
                        <td className="py-2">{winnerLabel(r, v.winnerId)}</td>
                        <td className="py-2 font-mono">
                          {v.kills ?? "–"}/{v.deaths ?? "–"}/{v.assists ?? "–"}
                        </td>
                        <td className="py-2">{v.isMvp ? "✔" : "–"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <input
                  value={notes[r.id] ?? ""}
                  onChange={(e) => setNotes((n) => ({ ...n, [r.id]: e.target.value }))}
                  maxLength={500}
                  placeholder="Тэмдэглэл (заавал биш)"
                  className="mt-4 w-full rounded-lg border border-white/10 bg-bg px-3 py-2 text-sm text-text-primary focus:border-teal focus:outline-none"
                />

                <div className="mt-4 flex flex-wrap gap-3">
                  {[a, b].map((p, i) => (
                    <button
                      key={p.id}
                      disabled={busy}
                      onClick={() => void decide(r, "APPROVED", p.id)}
                      className={`flex-1 rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 ${
                        agreedWinner === p.id
                          ? "bg-teal text-bg hover:bg-teal/90"
                          : "border border-teal/40 text-teal hover:bg-teal/10"
                      }`}
                    >
                      {i === 0 ? "A" : "B"} ({label(p)}) яллаа
                    </button>
                  ))}
                  <button
                    disabled={busy}
                    onClick={() => void decide(r, "REJECTED")}
                    className="rounded-xl border border-coral/40 px-4 py-2.5 text-sm font-semibold text-coral hover:bg-coral/10 disabled:opacity-50"
                  >
                    Цуцлах
                  </button>
                </div>
              </section>
            );
          })}
        </div>
      </main>
    </div>
  );
}
