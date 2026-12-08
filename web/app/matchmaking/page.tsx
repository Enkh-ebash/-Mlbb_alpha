"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api, ApiError } from "@/lib/api";
import { NavBar } from "@/components/NavBar";
import { Button } from "@/components/Button";
import { ChatPanel } from "@/components/ChatPanel";

type QueueState = "IDLE" | "SEARCHING" | "MATCHED";
type ResultState = "NONE" | "WAITING_FOR_OPPONENT" | "APPROVED" | "PENDING_REVIEW" | "DISPUTED" | "CANCELLED";

interface MatchInfo {
  id: string;
  roomCode: string | null;
  status: string;
  opponentId: string;
}

export default function MatchmakingPage() {
  const { token, user, loading } = useAuth();
  const router = useRouter();

  const [queueState, setQueueState] = useState<QueueState>("IDLE");
  const [waitedSeconds, setWaitedSeconds] = useState(0);
  const [match, setMatch] = useState<MatchInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const [roomCodeInput, setRoomCodeInput] = useState("");
  const [savingRoomCode, setSavingRoomCode] = useState(false);
  const [roomCodeError, setRoomCodeError] = useState<string | null>(null);

  const [resultState, setResultState] = useState<ResultState>("NONE");
  const [submittingResult, setSubmittingResult] = useState(false);
  const [resultError, setResultError] = useState<string | null>(null);
  const [winnerId, setWinnerId] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !token) router.replace("/login");
  }, [loading, token, router]);

  const stopPolling = useCallback(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    if (timerRef.current) clearInterval(timerRef.current);
    pollRef.current = null;
    timerRef.current = null;
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  const loadMatch = useCallback(
    async (t: string, matchId: string, opponentId: string) => {
      const m = await api.match.get(t, matchId);
      if (["COMPLETED", "DISPUTED", "CANCELLED"].includes(m.status)) {
        // That lobby is already over — don't drag the player back into it.
        setMatch(null);
        setQueueState("IDLE");
        return;
      }
      setMatch({ id: m.id, roomCode: m.roomCode, status: m.status, opponentId });
      setQueueState("MATCHED");
    },
    []
  );

  /** Polls /status every 3s. The poll doubles as the heartbeat that keeps our queue entry alive. */
  const startPolling = useCallback(
    (t: string, queuedAt?: string) => {
      stopPolling();
      const started = queuedAt ? new Date(queuedAt).getTime() : Date.now();
      setWaitedSeconds(Math.max(0, Math.floor((Date.now() - started) / 1000)));
      timerRef.current = setInterval(() => setWaitedSeconds((s) => s + 1), 1000);

      let inFlight = false;
      pollRef.current = setInterval(async () => {
        if (inFlight) return; // never overlap requests
        inFlight = true;
        try {
          const status = await api.matchmaking.status(t);
          if (!pollRef.current) return; // cancelled while the request was in flight
          if (status.status === "MATCHED" && status.matchId && status.matchedWith) {
            stopPolling();
            await loadMatch(t, status.matchId, status.matchedWith);
          } else if (status.status === "IDLE") {
            stopPolling();
            setQueueState("IDLE");
          }
        } catch {
          // transient poll failure — try again on the next tick
        } finally {
          inFlight = false;
        }
      }, 3000);
    },
    [stopPolling, loadMatch]
  );

  // Restore state after a page reload: we may still be SEARCHING or MATCHED on the server.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    api.matchmaking
      .status(token)
      .then(async (status) => {
        if (cancelled) return;
        if (status.status === "SEARCHING") {
          setQueueState("SEARCHING");
          startPolling(token, status.queuedAt);
        } else if (status.status === "MATCHED" && status.matchId && status.matchedWith) {
          await loadMatch(token, status.matchId, status.matchedWith);
        }
      })
      .catch(() => {
        /* stay IDLE */
      });
    return () => {
      cancelled = true;
    };
  }, [token, startPolling, loadMatch]);

  async function handleJoinQueue() {
    if (!token) return;
    setError(null);
    try {
      await api.matchmaking.joinQueue(token);
      setQueueState("SEARCHING");
      startPolling(token);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Queue-д орж чадсангүй.");
    }
  }

  async function handleLeaveQueue() {
    if (!token) return;
    stopPolling();
    try {
      await api.matchmaking.leaveQueue(token);
    } catch {
      // 404 = the matcher already paired us; the restore effect / next visit will pick the match up
    } finally {
      setQueueState("IDLE");
    }
  }

  /** Applies the server's view of the match (opponent may have reported / closed it). */
  const applyMatchState = useCallback(
    (m: { status: string; roomCode: string | null; result?: { status: string; winnerId: string } | null }) => {
      if (m.status === "COMPLETED") {
        setWinnerId(m.result?.winnerId ?? null);
        setResultState("APPROVED");
      } else if (m.status === "DISPUTED") {
        setResultState((prev) => (prev === "PENDING_REVIEW" ? prev : "DISPUTED"));
      } else if (m.status === "CANCELLED") {
        setResultState("CANCELLED");
      }
      setMatch((prev) => (prev ? { ...prev, roomCode: m.roomCode ?? prev.roomCode, status: m.status } : prev));
    },
    []
  );

  const matchId = match?.id;
  const lobbyOver =
    resultState === "APPROVED" ||
    resultState === "DISPUTED" ||
    resultState === "PENDING_REVIEW" ||
    resultState === "CANCELLED";

  // While a lobby is open keep checking it: the player who reported FIRST must learn the
  // outcome when the opponent reports (before this they waited forever), and the room code
  // typed by the opponent shows up too.
  useEffect(() => {
    if (!token || !matchId || lobbyOver) return;
    let stopped = false;
    const tick = async () => {
      try {
        const m = await api.match.get(token, matchId);
        if (!stopped) applyMatchState(m);
      } catch {
        /* transient */
      }
    };
    const t = setInterval(tick, 3000);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [token, matchId, lobbyOver, applyMatchState]);

  async function handleSaveRoomCode() {
    if (!token || !match || !roomCodeInput.trim()) return;
    setSavingRoomCode(true);
    setRoomCodeError(null);
    try {
      const updated = await api.match.setRoomCode(token, match.id, roomCodeInput.trim());
      setMatch({ ...match, roomCode: updated.roomCode, status: updated.status });
    } catch (err) {
      setRoomCodeError(err instanceof ApiError ? err.message : "Room code хадгалж чадсангүй.");
    } finally {
      setSavingRoomCode(false);
    }
  }

  async function handleReportResult(won: boolean) {
    if (!token || !match || !user) return;
    setSubmittingResult(true);
    setResultError(null);
    try {
      const winnerId = won ? user.id : match.opponentId;
      const res = await api.match.submitResult(token, match.id, { winnerId });
      setResultState(res.status);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        // Opponent already finished the lobby — show the real outcome instead of an error.
        try {
          applyMatchState(await api.match.get(token, match.id));
        } catch {
          setResultError(err.message);
        }
      } else {
        setResultError(err instanceof ApiError ? err.message : "Сервертэй холбогдож чадсангүй.");
      }
    } finally {
      setSubmittingResult(false);
    }
  }

  const lobbyClosed = lobbyOver;

  return (
    <div className="min-h-screen bg-bg">
      <NavBar />
      <main className="mx-auto flex max-w-2xl flex-col items-center px-6 py-20 text-center">
        {queueState === "IDLE" && (
          <>
            <h1 className="font-display text-3xl font-bold text-text-primary">Тоглоход бэлэн үү?</h1>
            <p className="mt-3 max-w-sm text-text-secondary">
              Queue-д ортол, эрэмбэ ойролцоо тоглогчтой автоматаар тохируулна.
            </p>
            <div className="mt-8 w-full max-w-xs">
              <Button onClick={handleJoinQueue}>Queue-д орох</Button>
            </div>
          </>
        )}

        {queueState === "SEARCHING" && (
          <>
            <div className="h-16 w-16 animate-pulse rounded-full border-4 border-primary border-t-transparent" />
            <h1 className="mt-6 font-display text-2xl font-bold text-text-primary">Тоглогч хайж байна…</h1>
            <p className="mt-2 text-text-secondary">{waitedSeconds} секунд хүлээж байна</p>
            <div className="mt-8 w-full max-w-xs">
              <Button variant="outline" onClick={handleLeaveQueue}>
                Цуцлах
              </Button>
            </div>
          </>
        )}

        {queueState === "MATCHED" && match && token && user && (
          <div className="w-full">
            <span className="font-display text-sm font-medium text-teal">Тохирол олдлоо!</span>
            <h1 className="mt-2 font-display text-2xl font-bold text-text-primary">Тоглолтод бэлдэнэ үү</h1>

            <div className="mt-8 rounded-2xl border border-teal/30 bg-surface p-6 text-left">
              <p className="text-sm text-text-secondary">Match ID</p>
              <p className="font-mono text-text-primary">{match.id}</p>

              <p className="mt-4 text-sm text-text-secondary">Room code</p>
              {match.roomCode ? (
                <p className="font-mono text-lg text-text-primary">{match.roomCode}</p>
              ) : (
                <div className="mt-2 flex gap-2">
                  <input
                    value={roomCodeInput}
                    onChange={(e) => setRoomCodeInput(e.target.value)}
                    placeholder="MLBB дотор custom room үүсгээд код-оо энд бич"
                    className="flex-1 rounded-lg border border-white/10 bg-bg px-3 py-2 text-sm text-text-primary focus:border-teal focus:outline-none"
                  />
                  <button
                    onClick={handleSaveRoomCode}
                    disabled={savingRoomCode || !roomCodeInput.trim()}
                    className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
                  >
                    Хадгалах
                  </button>
                </div>
              )}
              {roomCodeError && <p className="mt-2 text-sm text-coral">{roomCodeError}</p>}
            </div>

            <div className="mt-6 rounded-2xl border border-white/10 bg-surface p-6 text-left">
              <h3 className="font-display text-sm font-bold text-text-primary">Тоглолт дууссан уу?</h3>

              {resultState === "NONE" && (
                <>
                  <p className="mt-1 text-sm text-text-secondary">
                    Тоглолт дуусмагц хэн хожсоноо тэмдэглээрэй. Хоёр тал тохирвол автоматаар
                    баталгаажина.
                  </p>
                  <div className="mt-4 flex gap-3">
                    <button
                      onClick={() => handleReportResult(true)}
                      disabled={submittingResult}
                      className="flex-1 rounded-xl bg-teal px-4 py-2.5 text-sm font-semibold text-bg hover:bg-teal/90 disabled:opacity-50"
                    >
                      Би яллаа
                    </button>
                    <button
                      onClick={() => handleReportResult(false)}
                      disabled={submittingResult}
                      className="flex-1 rounded-xl border border-coral/40 px-4 py-2.5 text-sm font-semibold text-coral hover:bg-coral/10 disabled:opacity-50"
                    >
                      Би хожигдлоо
                    </button>
                  </div>
                </>
              )}

              {resultState === "WAITING_FOR_OPPONENT" && (
                <p className="mt-2 text-sm text-text-secondary">
                  Илгээгдлээ — өрсөлдөгчийн тэмдэглэхийг хүлээж байна…
                </p>
              )}

              {resultState === "APPROVED" && (
                <p className="mt-2 text-sm text-teal">
                  {winnerId === user.id ? "Та яллаа 🎉" : winnerId ? "Та хожигдлоо." : "Үр дүн баталгаажлаа."}{" "}
                  Хоёр тал тохирсон тул автоматаар баталгаажиж Elo шинэчлэгдлээ. Лобби хаагдлаа.
                </p>
              )}

              {resultState === "CANCELLED" && (
                <p className="mt-2 text-sm text-coral">
                  Admin энэ тоглолтыг цуцаллаа — Elo өөрчлөгдөөгүй. Лобби хаагдлаа.
                </p>
              )}

              {resultState === "PENDING_REVIEW" && (
                <p className="mt-2 text-sm text-teal">
                  Хоёулаа тохирлоо — үр дүнг admin баталгаажуулна. Лобби хаагдлаа.
                </p>
              )}

              {resultState === "DISPUTED" && (
                <p className="mt-2 text-sm text-coral">
                  Хоёр талын мэдээлэл зөрчилдлөө — admin шалгах хүртэл хүлээнэ үү. Лобби
                  хаагдлаа.
                </p>
              )}

              {resultError && <p className="mt-3 text-sm text-coral">{resultError}</p>}

              {lobbyClosed && (
                <div className="mt-4">
                  <Button
                    onClick={() => {
                      setMatch(null);
                      setResultState("NONE");
                      setWinnerId(null);
                      setRoomCodeInput("");
                      setQueueState("IDLE");
                    }}
                  >
                    Шинэ тоглолт хайх
                  </Button>
                </div>
              )}
            </div>

            {!lobbyClosed && <ChatPanel token={token} matchId={match.id} selfUserId={user.id} />}
          </div>
        )}

        {error && <p className="mt-6 text-sm text-coral">{error}</p>}
      </main>
    </div>
  );
}
