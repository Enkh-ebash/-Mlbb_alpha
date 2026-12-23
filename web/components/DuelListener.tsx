"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { useSocket } from "@/lib/socket-context";
import { api, PlayerLite } from "@/lib/api";
import { Avatar } from "./Avatar";

interface Invite {
  from: string;
  player?: PlayerLite;
}

/** Global overlay: incoming friend duel invites, "match started" redirects and the "you have a live match" banner. */
export function DuelListener() {
  const { token } = useAuth();
  const socket = useSocket();
  const router = useRouter();
  const pathname = usePathname();
  const [invites, setInvites] = useState<Invite[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [activeMatchId, setActiveMatchId] = useState<string | null>(null);

  useEffect(() => {
    if (!socket) return;

    const onInvited = async ({ from, expiresInSeconds }: { from: string; expiresInSeconds: number }) => {
      const [player] = await api.auth.lookup([from]).catch(() => []);
      setInvites((prev) => [...prev.filter((i) => i.from !== from), { from, player }]);
      setTimeout(() => setInvites((prev) => prev.filter((i) => i.from !== from)), expiresInSeconds * 1000);
    };
    const onStarted = ({ matchId }: { matchId: string }) => {
      setInvites([]);
      router.push(`/match/${matchId}`);
    };
    const onDeclined = ({ reason }: { reason?: string }) => {
      setNotice(reason ?? "Урилга татгалзагдлаа.");
      setTimeout(() => setNotice(null), 5000);
    };

    socket.on("duel:invited", onInvited);
    socket.on("duel:started", onStarted);
    socket.on("duel:declined", onDeclined);
    return () => {
      socket.off("duel:invited", onInvited);
      socket.off("duel:started", onStarted);
      socket.off("duel:declined", onDeclined);
    };
  }, [socket, router]);

  // Remind the player about an unfinished match (also after a page reload).
  useEffect(() => {
    if (!token) {
      setActiveMatchId(null);
      return;
    }
    let stopped = false;
    const check = () =>
      api.match
        .active(token)
        .then((m) => !stopped && setActiveMatchId(m?.id ?? null))
        .catch(() => {});
    check();
    const t = setInterval(check, 10_000);
    return () => {
      stopped = true;
      clearInterval(t);
    };
  }, [token, pathname]);

  function respond(from: string, accept: boolean) {
    setInvites((prev) => prev.filter((i) => i.from !== from));
    socket?.emit(accept ? "duel:accept" : "duel:decline", { from }, (res: { ok: boolean; error?: string }) => {
      if (!res?.ok && res?.error) {
        setNotice(res.error);
        setTimeout(() => setNotice(null), 5000);
      }
    });
  }

  const onMatchPage = activeMatchId ? pathname === `/match/${activeMatchId}` : false;

  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-50 flex flex-col items-center gap-3 px-4">
      {activeMatchId && !onMatchPage && (
        <Link
          href={`/match/${activeMatchId}`}
          className="pointer-events-auto rounded-2xl bg-gradient-to-r from-primary to-azure px-6 py-3 text-xl font-semibold text-white shadow-[0_0_30px_rgba(139,92,246,0.5)]"
        >
          Таны тоглолт үргэлжилж байна — буцах →
        </Link>
      )}
      {invites.map((i) => (
        <div key={i.from} className="pointer-events-auto flex items-center gap-4 rounded-2xl border border-primary/40 bg-surface px-5 py-4 shadow-2xl">
          <Avatar name={i.player?.username ?? "?"} src={i.player?.avatarUrl} className="h-12 w-12 rounded-xl" />
          <p className="text-xl text-text-primary">
            <span className="font-bold">{i.player?.username ?? "Найз"}</span> тантай 1v1 тоглохыг урьж байна
          </p>
          <button onClick={() => respond(i.from, true)} className="rounded-xl bg-gradient-to-r from-primary to-azure px-5 py-2 text-lg font-semibold text-white">
            Accept
          </button>
          <button onClick={() => respond(i.from, false)} className="rounded-xl border border-primary/30 px-4 py-2 text-lg text-text-secondary hover:text-coral">
            Decline
          </button>
        </div>
      ))}
      {notice && <p role="status" className="pointer-events-auto rounded-xl border border-primary/30 bg-surface px-5 py-3 text-lg text-text-primary">{notice}</p>}
    </div>
  );
}
