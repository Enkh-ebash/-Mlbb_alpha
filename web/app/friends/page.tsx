"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { useSocket } from "@/lib/socket-context";
import { api, ApiError, FriendEntry, PlayerLite } from "@/lib/api";
import { NavBar } from "@/components/NavBar";
import { Avatar } from "@/components/Avatar";
import { PlayerSearch } from "@/components/PlayerSearch";

interface Lists {
  friends: FriendEntry[];
  incoming: FriendEntry[];
  outgoing: FriendEntry[];
}

export default function FriendsPage() {
  const { token, loading } = useAuth();
  const socket = useSocket();
  const router = useRouter();
  const [lists, setLists] = useState<Lists | null>(null);
  const [online, setOnline] = useState<Set<string>>(new Set());
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !token) router.replace("/login");
  }, [loading, token, router]);

  const load = useCallback(() => {
    if (token) api.friends.list(token).then(setLists).catch(() => setMessage("Найзуудыг ачаалж чадсангүй."));
  }, [token]);
  useEffect(load, [load]);

  // Presence of friends, refreshed every 10s.
  const friendIds = lists?.friends.map((f) => f.user.id).join(",") ?? "";
  useEffect(() => {
    if (!socket || !friendIds) return;
    const ask = () =>
      socket.emit("presence:query", friendIds.split(","), (res: { ok: boolean; online?: string[] }) => {
        if (res?.ok) setOnline(new Set(res.online));
      });
    if (socket.connected) ask();
    socket.on("connect", ask);
    const t = setInterval(ask, 10_000);
    return () => {
      socket.off("connect", ask);
      clearInterval(t);
    };
  }, [socket, friendIds]);

  async function run(fn: () => Promise<unknown>, ok?: string) {
    setMessage(null);
    try {
      await fn();
      if (ok) setMessage(ok);
      load();
    } catch (err) {
      setMessage(err instanceof ApiError ? err.message : "Алдаа гарлаа.");
    }
  }

  function challenge(to: string) {
    socket?.emit("duel:invite", { to }, (res: { ok: boolean; error?: string }) =>
      setMessage(res?.ok ? "Урилга илгээгдлээ — найз Accept дарахыг хүлээнэ үү." : res?.error ?? "Урилга илгээж чадсангүй.")
    );
  }

  const add = (p: PlayerLite) => token && run(() => api.friends.request(token, p.id), `${p.username}-д хүсэлт илгээлээ.`);

  return (
    <div className="min-h-screen bg-bg">
      <NavBar />
      <main className="mx-auto max-w-4xl px-6 py-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <h1 className="text-4xl font-bold text-text-primary">Friends</h1>
          <PlayerSearch placeholder="Add a friend…" onPick={add} />
        </div>
        {message && <p role="status" className="mt-4 text-lg text-primary">{message}</p>}

        {lists && lists.incoming.length > 0 && (
          <section className="mt-8">
            <h2 className="text-2xl font-bold text-text-primary">Requests ({lists.incoming.length})</h2>
            <ul className="mt-3 space-y-2">
              {lists.incoming.map((f) => (
                <li key={f.friendshipId} className="flex items-center gap-4 rounded-2xl border border-primary/30 bg-surface px-5 py-3">
                  <Avatar name={f.user.username} src={f.user.avatarUrl} className="h-12 w-12 rounded-xl" />
                  <Link href={`/players/${f.user.id}`} className="flex-1 truncate text-xl text-text-primary hover:text-primary">{f.user.username}</Link>
                  <button onClick={() => token && run(() => api.friends.accept(token, f.friendshipId))} className="rounded-xl bg-gradient-to-r from-primary to-azure px-5 py-2 text-lg font-semibold text-white">Accept</button>
                  <button onClick={() => token && run(() => api.friends.remove(token, f.friendshipId))} className="rounded-xl border border-primary/30 px-4 py-2 text-lg text-text-secondary hover:text-coral">Decline</button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="mt-8">
          <h2 className="text-2xl font-bold text-text-primary">Friends {lists ? `(${lists.friends.length})` : ""}</h2>
          {lists === null && <p className="mt-3 text-lg text-text-secondary">Ачаалж байна…</p>}
          {lists?.friends.length === 0 && <p className="mt-3 text-lg text-text-secondary">Найз алга. Дээрх хайлтаар тоглогч олж нэмээрэй.</p>}
          <ul className="mt-3 space-y-2">
            {lists?.friends.map((f) => {
              const isOnline = online.has(f.user.id);
              return (
                <li key={f.friendshipId} className="flex flex-wrap items-center gap-4 rounded-2xl border border-primary/25 bg-surface px-5 py-3">
                  <span className="relative">
                    <Avatar name={f.user.username} src={f.user.avatarUrl} className="h-12 w-12 rounded-xl" />
                    <span className={`absolute -bottom-1 -right-1 h-4 w-4 rounded-full border-2 border-surface ${isOnline ? "bg-teal" : "bg-text-secondary/50"}`} title={isOnline ? "Online" : "Offline"} />
                  </span>
                  <Link href={`/players/${f.user.id}`} className="min-w-0 flex-1 truncate text-xl text-text-primary hover:text-primary">
                    {f.user.username} <span className="text-base text-text-secondary">· {f.user.eloRating} MMR</span>
                  </Link>
                  <button
                    onClick={() => challenge(f.user.id)}
                    disabled={!isOnline}
                    title={isOnline ? "1v1 урих" : "Найз онлайн биш"}
                    className="rounded-xl bg-gradient-to-r from-primary to-azure px-5 py-2 text-lg font-semibold text-white disabled:opacity-40"
                  >
                    Challenge
                  </button>
                  <Link href={`/messages?to=${f.user.id}`} className="rounded-xl border border-primary/30 px-4 py-2 text-lg text-text-primary hover:border-primary">Message</Link>
                  <button
                    onClick={() => token && window.confirm(`${f.user.username}-г найзуудаас хасах уу?`) && run(() => api.friends.remove(token, f.friendshipId))}
                    className="rounded-xl px-3 py-2 text-lg text-text-secondary hover:text-coral"
                    aria-label={`Remove ${f.user.username}`}
                  >
                    ✕
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        {lists && lists.outgoing.length > 0 && (
          <section className="mt-8">
            <h2 className="text-xl font-bold text-text-secondary">Sent requests</h2>
            <ul className="mt-3 space-y-2">
              {lists.outgoing.map((f) => (
                <li key={f.friendshipId} className="flex items-center gap-4 rounded-2xl border border-primary/15 bg-surface px-5 py-3">
                  <Avatar name={f.user.username} src={f.user.avatarUrl} className="h-10 w-10 rounded-lg" />
                  <span className="flex-1 truncate text-lg text-text-primary">{f.user.username}</span>
                  <button onClick={() => token && run(() => api.friends.remove(token, f.friendshipId))} className="text-lg text-text-secondary hover:text-coral">Cancel</button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </main>
    </div>
  );
}
