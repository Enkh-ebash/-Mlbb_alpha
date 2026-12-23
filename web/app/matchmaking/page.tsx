"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api, ApiError } from "@/lib/api";
import { NavBar } from "@/components/NavBar";
import { Button } from "@/components/Button";

type QueueState = "IDLE" | "SEARCHING";

/** Queue only. As soon as a match is found the player is sent to its room (/match/[id]) for ready-check and veto. */
export default function MatchmakingPage() {
  const { token, loading } = useAuth();
  const router = useRouter();
  const [queueState, setQueueState] = useState<QueueState>("IDLE");
  const [waitedSeconds, setWaitedSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);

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

  /** Polling /status every 3s doubles as the heartbeat that keeps our queue entry alive. */
  const startPolling = useCallback(
    (t: string, queuedAt?: string) => {
      stopPolling();
      const started = queuedAt ? new Date(queuedAt).getTime() : Date.now();
      setWaitedSeconds(Math.max(0, Math.floor((Date.now() - started) / 1000)));
      timerRef.current = setInterval(() => setWaitedSeconds((s) => s + 1), 1000);

      let inFlight = false;
      pollRef.current = setInterval(async () => {
        if (inFlight) return;
        inFlight = true;
        try {
          const status = await api.matchmaking.status(t);
          if (!pollRef.current) return;
          if (status.status === "MATCHED" && status.matchId) {
            stopPolling();
            router.push(`/match/${status.matchId}`);
          } else if (status.status === "IDLE") {
            stopPolling();
            setQueueState("IDLE");
          }
        } catch {
          /* transient — retry next tick */
        } finally {
          inFlight = false;
        }
      }, 3000);
    },
    [stopPolling, router]
  );

  // Page opened while already searching / in a match.
  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    (async () => {
      try {
        const active = await api.match.active(token);
        if (cancelled) return;
        if (active) return router.replace(`/match/${active.id}`);
        const status = await api.matchmaking.status(token);
        if (cancelled) return;
        if (status.status === "SEARCHING") {
          setQueueState("SEARCHING");
          startPolling(token, status.queuedAt);
        }
      } catch {
        /* stay IDLE */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, startPolling, router]);

  async function handleJoinQueue() {
    if (!token) return;
    setError(null);
    try {
      await api.matchmaking.joinQueue(token);
      setQueueState("SEARCHING");
      startPolling(token);
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        const active = await api.match.active(token).catch(() => null);
        if (active) return router.push(`/match/${active.id}`);
      }
      setError(err instanceof ApiError ? err.message : "Queue-д орж чадсангүй.");
    }
  }

  async function handleLeaveQueue() {
    if (!token) return;
    stopPolling();
    try {
      await api.matchmaking.leaveQueue(token);
    } catch {
      /* 404 = the matcher already paired us; the next status check sends us to the match */
    } finally {
      setQueueState("IDLE");
    }
  }

  return (
    <div className="min-h-screen bg-bg">
      <NavBar />
      <main className="mx-auto flex max-w-2xl flex-col items-center px-6 py-24 text-center">
        {queueState === "IDLE" ? (
          <>
            <h1 className="text-5xl font-bold text-text-primary">Ready to play?</h1>
            <p className="mt-4 max-w-md text-xl text-text-secondary">
              Queue-д ортол, эрэмбэ ойролцоо тоглогчтой тохируулна. Олдсоны дараа Accept дарж, hero ban хийгээд тоглоно.
            </p>
            <div className="mt-10 w-full max-w-xs">
              <Button onClick={handleJoinQueue}>Find match</Button>
            </div>
          </>
        ) : (
          <>
            <div className="h-20 w-20 animate-spin rounded-full border-4 border-primary border-t-transparent" />
            <h1 className="mt-8 text-4xl font-bold text-text-primary">Тоглогч хайж байна…</h1>
            <p className="mt-2 text-xl text-text-secondary">{waitedSeconds} секунд</p>
            <div className="mt-8 w-full max-w-xs">
              <Button variant="outline" onClick={handleLeaveQueue}>Цуцлах</Button>
            </div>
          </>
        )}
        {error && <p role="alert" className="mt-6 text-lg text-coral">{error}</p>}
      </main>
    </div>
  );
}
