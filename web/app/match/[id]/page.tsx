"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api, ApiError, EloPoint, PlayerLite, RoomMatch } from "@/lib/api";
import { useCountdown } from "@/lib/useCountdown";
import { levelProgress } from "@/lib/rank";
import { NavBar } from "@/components/NavBar";
import { Avatar } from "@/components/Avatar";
import { ChatPanel } from "@/components/ChatPanel";

type Hero = { id: string; name: string; imageUrl: string | null };

function PlayerCard({ p, ready, align }: { p: PlayerLite | undefined; ready?: boolean; align: "left" | "right" }) {
  return (
    <div className={`flex items-center gap-4 ${align === "right" ? "flex-row-reverse text-right" : ""}`}>
      <Avatar name={p?.username ?? "?"} src={p?.avatarUrl} className="h-20 w-20 rounded-2xl text-3xl" />
      <div>
        <p className="text-3xl font-bold text-text-primary">{p?.username ?? "…"}</p>
        <p className="text-lg text-text-secondary">
          {p && p.eloRating > 0 ? `Level ${levelProgress(p.eloRating).level} · ${p.eloRating} MMR` : ""}
        </p>
        {ready !== undefined && (
          <p className={`text-lg font-semibold ${ready ? "text-teal" : "text-text-secondary"}`}>{ready ? "✓ Ready" : "Waiting…"}</p>
        )}
      </div>
    </div>
  );
}

export default function MatchRoomPage() {
  const { id } = useParams<{ id: string }>();
  const { token, user, loading } = useAuth();
  const router = useRouter();

  const [match, setMatch] = useState<RoomMatch | null>(null);
  const [players, setPlayers] = useState<Map<string, PlayerLite>>(new Map());
  const [heroes, setHeroes] = useState<Hero[]>([]);
  const [selectedHero, setSelectedHero] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const [roomCodeInput, setRoomCodeInput] = useState("");
  const [reported, setReported] = useState(false);
  const [eloChange, setEloChange] = useState<EloPoint | null>(null);
  const lookedUp = useRef(false);

  useEffect(() => {
    if (!loading && !token) router.replace("/login");
  }, [loading, token, router]);

  const refresh = useCallback(async () => {
    if (!token) return;
    try {
      setMatch(await api.match.room(token, id));
      setLoadFailed(false);
    } catch (err) {
      if (err instanceof ApiError && (err.status === 403 || err.status === 404)) setLoadFailed(true);
    }
  }, [token, id]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const phase = match ? match.phase ?? "LIVE" : undefined;
  const bans = match?.bans ?? [];
  const finished = match ? ["COMPLETED", "DISPUTED", "CANCELLED"].includes(match.status) : false;

  // Fast polling while the timers matter, relaxed once the lobby is live or over.
  useEffect(() => {
    if (!match || finished) return;
    const t = setInterval(refresh, phase === "LIVE" ? 3000 : 1500);
    return () => clearInterval(t);
  }, [phase, finished, refresh]); // eslint-disable-line react-hooks/exhaustive-deps

  // Names / avatars of both players, once.
  useEffect(() => {
    if (!match || lookedUp.current) return;
    lookedUp.current = true;
    api.auth
      .lookup([match.playerAId, match.playerBId])
      .then((list) => setPlayers(new Map(list.map((p) => [p.id, p]))))
      .catch(() => {
        // auth-service is an older build without the lookup route: show at least ourselves
        if (user) setPlayers(new Map([[user.id, { id: user.id, username: user.username, avatarUrl: null, eloRating: user.eloRating }]]));
      });
  }, [match]);

  // Hero list for the veto grid.
  useEffect(() => {
    if (phase === "VETO" && heroes.length === 0) api.hero.list().then(setHeroes).catch(() => setError("Баатруудын жагсаалтыг ачаалж чадсангүй."));
  }, [phase, heroes.length]);

  // After a finished game, show the Elo gain/loss as soon as elo-service has applied it.
  useEffect(() => {
    if (!match || match.status !== "COMPLETED" || !user || eloChange) return;
    let tries = 0;
    const t = setInterval(async () => {
      tries++;
      const h = await api.elo.history(user.id, 5).catch(() => []);
      const hit = h.find((p) => p.matchId === match.id);
      if (hit) {
        setEloChange(hit);
        clearInterval(t);
      } else if (tries >= 10) clearInterval(t);
    }, 2000);
    return () => clearInterval(t);
  }, [match?.status, match?.id, user, eloChange]); // eslint-disable-line react-hooks/exhaustive-deps

  const readyLeft = useCountdown(phase === "READY_CHECK" ? match?.readyDeadline : null, match?.serverNow);
  const turnLeft = useCountdown(phase === "VETO" ? match?.turnDeadline : null, match?.serverNow);

  const bannedIds = useMemo(() => new Set(bans.map((b) => b.heroId)), [bans]);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      await refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Сервертэй холбогдож чадсангүй.");
      await refresh();
    } finally {
      setBusy(false);
    }
  }

  if (loadFailed) {
    return (
      <div className="min-h-screen bg-bg">
        <NavBar />
        <p className="mx-auto max-w-3xl px-6 py-16 text-xl text-coral">Тоглолт олдсонгүй эсвэл та оролцогч биш байна.</p>
      </div>
    );
  }
  if (!match || !user || !token) {
    return (
      <div className="min-h-screen bg-bg">
        <NavBar />
        <p className="mx-auto max-w-3xl px-6 py-16 text-xl text-text-secondary">Ачаалж байна…</p>
      </div>
    );
  }

  const meIsA = user.id === match.playerAId;
  const opponentId = meIsA ? match.playerBId : match.playerAId;
  const myReady = meIsA ? match.readyA : match.readyB;
  const myTurn = phase === "VETO" && match.turnUserId === user.id;
  const winnerId = match.result?.winnerId ?? null;
  const fallback = (id: string): PlayerLite => ({ id, username: id === user.id ? user.username : "Opponent", avatarUrl: null, eloRating: 0 });
  const pa = players.get(match.playerAId) ?? fallback(match.playerAId);
  const pb = players.get(match.playerBId) ?? fallback(match.playerBId);

  return (
    <div className="min-h-screen bg-bg">
      <NavBar />
      <main className="mx-auto max-w-5xl px-6 py-8">
        {/* Header: the two players */}
        <section className="rounded-3xl border border-primary/30 bg-surface p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-6">
            <PlayerCard p={pa} align="left" ready={phase === "READY_CHECK" ? match.readyA : undefined} />
            <span className="font-display text-4xl font-bold text-primary">VS</span>
            <PlayerCard p={pb} align="right" ready={phase === "READY_CHECK" ? match.readyB : undefined} />
          </div>
        </section>

        {error && <p role="alert" className="mt-4 text-lg text-coral">{error}</p>}

        {/* CANCELLED */}
        {match.status === "CANCELLED" && (
          <section className="mt-6 rounded-2xl border border-coral/40 bg-surface p-6">
            <h2 className="text-2xl font-bold text-coral">Тоглолт цуцлагдлаа</h2>
            <p className="mt-2 text-lg text-text-secondary">
              {match.cancelReason === "NO_SHOW"
                ? "Бэлэн болох хугацаанд хоёр тал accept хийгээгүй тул цуцлагдлаа. Elo өөрчлөгдөөгүй."
                : "Admin энэ тоглолтыг цуцаллаа — Elo өөрчлөгдөөгүй."}
            </p>
            <Link href="/matchmaking" className="mt-4 inline-block rounded-xl bg-gradient-to-r from-primary to-azure px-6 py-3 text-xl font-semibold text-white">
              Шинэ тоглолт хайх
            </Link>
          </section>
        )}

        {/* READY CHECK */}
        {match.status !== "CANCELLED" && phase === "READY_CHECK" && (
          <section className="mt-6 rounded-2xl border border-primary/30 bg-surface p-8 text-center">
            <h2 className="text-3xl font-bold text-text-primary">Тоглолт олдлоо!</h2>
            <p className="mt-2 text-xl text-text-secondary">Хоёр тал Accept дарсны дараа hero ban шат эхэлнэ.</p>
            <p className="mt-6 font-display text-7xl font-bold text-primary" aria-live="polite">{readyLeft ?? "—"}</p>
            <p className="text-lg text-text-secondary">секунд үлдлээ</p>
            {myReady ? (
              <p className="mt-6 text-2xl text-teal">✓ Та бэлэн — өрсөлдөгчийг хүлээж байна…</p>
            ) : (
              <button
                onClick={() => act(() => api.match.accept(token, match.id))}
                disabled={busy || readyLeft === 0}
                className="mt-6 rounded-2xl bg-gradient-to-r from-primary to-azure px-14 py-4 text-3xl font-bold text-white shadow-[0_0_40px_rgba(139,92,246,0.5)] hover:brightness-110 disabled:opacity-50"
              >
                ACCEPT
              </button>
            )}
          </section>
        )}

        {/* VETO */}
        {match.status !== "CANCELLED" && phase === "VETO" && (
          <section className="mt-6 rounded-2xl border border-primary/30 bg-surface p-6 sm:p-8">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="text-3xl font-bold text-text-primary">Hero Ban</h2>
                <p className="mt-1 text-xl text-text-secondary">
                  {myTurn ? "Таны ээлж — ban хийх баатраа сонго." : `${players.get(match.turnUserId ?? "")?.username ?? "Өрсөлдөгч"} ban хийж байна…`}
                </p>
              </div>
              <div className="text-center">
                <p className={`font-display text-6xl font-bold ${myTurn ? "text-primary" : "text-text-secondary"}`} aria-live="polite">{turnLeft ?? "—"}</p>
                <p className="text-base text-text-secondary">сек</p>
              </div>
            </div>

            <ul className="mt-5 flex flex-wrap gap-3">
              {bans.map((b) => (
                <li key={b.order} className="flex items-center gap-2 rounded-xl border border-coral/40 bg-bg/60 px-3 py-2">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  {b.heroImage && <img src={b.heroImage} alt="" className="h-8 w-8 rounded-md object-cover" />}
                  <span className="text-lg text-text-primary">{b.heroName}</span>
                  <span className="text-sm text-text-secondary">{players.get(b.userId)?.username}{b.auto ? " (auto)" : ""}</span>
                </li>
              ))}
            </ul>

            <div className="mt-6 grid max-h-[26rem] grid-cols-4 gap-2 overflow-y-auto sm:grid-cols-6 lg:grid-cols-8">
              {heroes.map((h) => {
                const banned = bannedIds.has(h.id);
                const selected = selectedHero === h.id;
                return (
                  <button
                    key={h.id}
                    disabled={!myTurn || banned || busy}
                    onClick={() => setSelectedHero(h.id)}
                    title={h.name}
                    aria-pressed={selected}
                    className={`flex flex-col items-center gap-1 rounded-xl border p-2 text-center ${banned ? "border-coral/30 opacity-30" : selected ? "border-primary bg-primary/20" : "border-primary/20 hover:border-primary/60"} disabled:cursor-not-allowed`}
                  >
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {h.imageUrl ? <img src={h.imageUrl} alt="" className="h-14 w-14 rounded-lg object-cover" /> : <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-surface-variant text-xl">{h.name.charAt(0)}</span>}
                    <span className="w-full truncate text-sm text-text-primary">{h.name}</span>
                  </button>
                );
              })}
            </div>

            {myTurn && (
              <button
                onClick={() => selectedHero && act(async () => { await api.match.ban(token, match.id, selectedHero); setSelectedHero(null); })}
                disabled={!selectedHero || busy}
                className="mt-6 rounded-xl bg-gradient-to-r from-coral to-orange px-10 py-3 text-2xl font-bold text-white disabled:opacity-40"
              >
                BAN {selectedHero ? heroes.find((h) => h.id === selectedHero)?.name : ""}
              </button>
            )}
          </section>
        )}

        {/* LIVE / FINISHED */}
        {match.status !== "CANCELLED" && phase === "LIVE" && (
          <>
            {bans.length > 0 && (
              <section className="mt-6 rounded-2xl border border-coral/30 bg-surface p-5">
                <h2 className="text-xl font-bold text-coral">Ban хийгдсэн баатрууд — тоглоомд сонгохгүй</h2>
                <ul className="mt-3 flex flex-wrap gap-2">
                  {bans.map((b) => (
                    <li key={b.order} className="flex items-center gap-2 rounded-lg bg-bg/60 px-3 py-1.5 text-lg text-text-primary">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      {b.heroImage && <img src={b.heroImage} alt="" className="h-7 w-7 rounded object-cover" />}
                      {b.heroName}
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="mt-6 rounded-2xl border border-teal/30 bg-surface p-6">
              <h2 className="text-2xl font-bold text-text-primary">Room code</h2>
              {match.roomCode ? (
                <p className="mt-2 font-mono text-3xl text-teal">{match.roomCode}</p>
              ) : finished ? (
                <p className="mt-2 text-lg text-text-secondary">Код оруулаагүй.</p>
              ) : (
                <div className="mt-3 flex gap-3">
                  <input
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value)}
                    maxLength={32}
                    placeholder="MLBB дотор custom room үүсгээд кодоо энд бич"
                    aria-label="Room code"
                    className="flex-1 rounded-xl border border-primary/25 bg-bg/60 px-4 py-3 text-lg text-text-primary focus:border-primary focus:outline-none"
                  />
                  <button
                    onClick={() => act(() => api.match.setRoomCode(token, match.id, roomCodeInput.trim()))}
                    disabled={busy || !roomCodeInput.trim()}
                    className="rounded-xl bg-gradient-to-r from-primary to-azure px-6 py-3 text-lg font-semibold text-white disabled:opacity-50"
                  >
                    Хадгалах
                  </button>
                </div>
              )}
            </section>

            <section className="mt-6 rounded-2xl border border-primary/25 bg-surface p-6">
              <h2 className="text-2xl font-bold text-text-primary">Тоглолтын үр дүн</h2>

              {match.status === "COMPLETED" ? (
                <div className="mt-3">
                  <p className={`text-3xl font-bold ${winnerId === user.id ? "text-teal" : "text-coral"}`}>{winnerId === user.id ? "VICTORY 🎉" : "DEFEAT"}</p>
                  <p className="mt-2 text-xl text-text-secondary">
                    {eloChange ? (
                      <>Elo: <b className={eloChange.delta >= 0 ? "text-teal" : "text-coral"}>{eloChange.delta >= 0 ? "+" : ""}{eloChange.delta}</b> ({eloChange.eloBefore} → {eloChange.eloAfter})</>
                    ) : "Elo шинэчлэгдэж байна…"}
                  </p>
                </div>
              ) : match.status === "DISPUTED" ? (
                <p className="mt-3 text-xl text-coral">Үр дүн admin-ий шалгалтад орлоо. Баталгаажихад Elo шинэчлэгдэнэ.</p>
              ) : reported ? (
                <p className="mt-3 text-xl text-text-secondary">Илгээгдлээ — өрсөлдөгчийн тэмдэглэхийг хүлээж байна…</p>
              ) : (
                <>
                  <p className="mt-2 text-lg text-text-secondary">Тоглолт дуусмагц хэн хожсоноо тэмдэглэнэ үү. Хоёр тал тохирвол автоматаар баталгаажна.</p>
                  <div className="mt-4 flex gap-3">
                    <button
                      onClick={() => act(async () => { await api.match.submitResult(token, match.id, { winnerId: user.id }); setReported(true); })}
                      disabled={busy}
                      className="flex-1 rounded-xl bg-teal px-4 py-3 text-xl font-bold text-bg disabled:opacity-50"
                    >
                      Би яллаа
                    </button>
                    <button
                      onClick={() => act(async () => { await api.match.submitResult(token, match.id, { winnerId: opponentId }); setReported(true); })}
                      disabled={busy}
                      className="flex-1 rounded-xl border border-coral/50 px-4 py-3 text-xl font-bold text-coral hover:bg-coral/10 disabled:opacity-50"
                    >
                      Би хожигдлоо
                    </button>
                  </div>
                </>
              )}

              {finished && (
                <Link href="/matchmaking" className="mt-5 inline-block rounded-xl bg-gradient-to-r from-primary to-azure px-6 py-3 text-xl font-semibold text-white">
                  Шинэ тоглолт хайх
                </Link>
              )}
            </section>
          </>
        )}

        {/* Chat is available for the whole lobby, until the match is over */}
        {!finished && <div className="mt-6"><ChatPanel token={token} matchId={match.id} selfUserId={user.id} /></div>}
      </main>
    </div>
  );
}
