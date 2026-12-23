"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import type { Socket } from "socket.io-client";
import { useAuth } from "@/lib/auth-context";
import { api, PlayerLite } from "@/lib/api";
import { connectChatSocket } from "@/lib/socket";
import { NavBar } from "@/components/NavBar";
import { Avatar } from "@/components/Avatar";
import { PlayerSearch } from "@/components/PlayerSearch";

interface DirectMessage {
  from: string;
  to: string;
  text: string;
  at: string;
}

function Messenger() {
  const { token, user, loading } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const peerId = params.get("to");

  const [peers, setPeers] = useState<string[]>([]); // conversation list, newest first
  const [profiles, setProfiles] = useState<Map<string, PlayerLite>>(new Map());
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState<string | null>(null);
  const socketRef = useRef<Socket | null>(null);
  const peerRef = useRef<string | null>(peerId);
  const scrollRef = useRef<HTMLDivElement>(null);

  peerRef.current = peerId;

  useEffect(() => {
    if (!loading && !token) router.replace("/login");
  }, [loading, token, router]);

  const loadProfiles = useCallback(async (ids: string[]) => {
    const missing = ids.filter(Boolean);
    if (missing.length === 0) return;
    const list = await api.auth.lookup(missing).catch(() => []);
    setProfiles((prev) => {
      const next = new Map(prev);
      list.forEach((p) => next.set(p.id, p));
      return next;
    });
  }, []);

  const loadHistory = useCallback((id: string) => {
    socketRef.current?.emit("dm:history", id, (res: { ok: boolean; messages?: DirectMessage[]; error?: string }) => {
      if (res.ok) setMessages(res.messages ?? []);
      else setError(res.error ?? "Түүхийг ачаалж чадсангүй.");
    });
  }, []);

  // One socket for the page's lifetime.
  useEffect(() => {
    if (!token || !user) return;
    const socket = connectChatSocket(token);
    socketRef.current = socket;

    socket.on("connect", () => {
      setError(null);
      socket.emit("dm:inbox", (res: { ok: boolean; inbox?: { peerId: string }[] }) => {
        if (!res.ok) return;
        const ids = (res.inbox ?? []).map((i) => i.peerId);
        setPeers((prev) => Array.from(new Set([...(peerRef.current ? [peerRef.current] : []), ...ids, ...prev])));
        loadProfiles(ids);
      });
      if (peerRef.current) loadHistory(peerRef.current);
    });
    socket.on("connect_error", () => setError("Чат сервертэй холбогдож чадсангүй."));

    socket.on("dm:message", (m: DirectMessage) => {
      const other = m.from === user.id ? m.to : m.from;
      setPeers((prev) => [other, ...prev.filter((p) => p !== other)]);
      loadProfiles([other]);
      if (other === peerRef.current) setMessages((prev) => [...prev, m]);
    });

    return () => {
      socket.disconnect();
      socketRef.current = null;
    };
  }, [token, user, loadProfiles, loadHistory]);

  // Switching conversation.
  useEffect(() => {
    setMessages([]);
    setError(null);
    if (!peerId) return;
    setPeers((prev) => (prev.includes(peerId) ? prev : [peerId, ...prev]));
    loadProfiles([peerId]);
    if (socketRef.current?.connected) loadHistory(peerId);
  }, [peerId, loadProfiles, loadHistory]);

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight });
  }, [messages]);

  function send() {
    const text = draft.trim();
    if (!text || !peerId || !socketRef.current) return;
    socketRef.current.emit("dm:send", { to: peerId, text }, (res: { ok: boolean; error?: string }) => {
      if (!res.ok) setError(res.error ?? "Илгээж чадсангүй.");
    });
    setDraft("");
  }

  const peer = peerId ? profiles.get(peerId) : undefined;

  return (
    <main className="mx-auto grid max-w-6xl gap-6 px-6 py-8 lg:grid-cols-[18rem_1fr]">
      <aside className="space-y-4">
        <h1 className="text-3xl font-bold text-text-primary">Messages</h1>
        <PlayerSearch placeholder="Find a player…" onPick={(p) => { setProfiles((m) => new Map(m).set(p.id, p)); router.push(`/messages?to=${p.id}`); }} />
        <ul className="space-y-2">
          {peers.length === 0 && <li className="text-lg text-text-secondary">Яриа алга. Тоглогч хайж эхлээрэй.</li>}
          {peers.map((id) => {
            const p = profiles.get(id);
            return (
              <li key={id}>
                <Link
                  href={`/messages?to=${id}`}
                  className={`flex items-center gap-3 rounded-xl border px-3 py-2.5 ${id === peerId ? "border-primary bg-surface-variant" : "border-primary/20 bg-surface hover:border-primary/50"}`}
                >
                  <Avatar name={p?.username ?? "?"} src={p?.avatarUrl} className="h-10 w-10 rounded-lg" />
                  <span className="truncate text-xl text-text-primary">{p?.username ?? "…"}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </aside>

      <section className="flex h-[70vh] flex-col rounded-2xl border border-primary/25 bg-surface">
        {peerId ? (
          <>
            <header className="flex items-center gap-3 border-b border-primary/15 px-5 py-4">
              <Avatar name={peer?.username ?? "?"} src={peer?.avatarUrl} className="h-10 w-10 rounded-lg" />
              <Link href={`/players/${peerId}`} className="text-2xl font-bold text-text-primary hover:text-primary">
                {peer?.username ?? "…"}
              </Link>
            </header>

            <div ref={scrollRef} className="flex-1 space-y-2 overflow-y-auto p-5">
              {messages.length === 0 && !error && <p className="text-center text-lg text-text-secondary">Мессеж бичиж эхлээрэй.</p>}
              {messages.map((m, i) => (
                <div
                  key={i}
                  className={`max-w-[75%] whitespace-pre-wrap break-words rounded-2xl px-4 py-2 text-lg ${m.from === user?.id ? "ml-auto bg-gradient-to-r from-primary to-azure text-white" : "bg-surface-variant text-text-primary"}`}
                >
                  {m.text}
                </div>
              ))}
            </div>

            {error && <p role="alert" className="px-5 pb-2 text-base text-coral">{error}</p>}
            <div className="flex gap-3 border-t border-primary/15 p-4">
              <input
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && send()}
                maxLength={500}
                placeholder="Мессеж бичих…"
                aria-label="Мессеж"
                className="flex-1 rounded-xl border border-primary/25 bg-bg/60 px-4 py-3 text-lg text-text-primary placeholder:text-text-secondary/50 focus:border-primary focus:outline-none"
              />
              <button onClick={send} className="rounded-xl bg-gradient-to-r from-primary to-azure px-6 py-3 text-lg font-semibold text-white hover:brightness-110">
                Send
              </button>
            </div>
          </>
        ) : (
          <p className="m-auto text-xl text-text-secondary">Зүүн талаас яриа сонгоно уу.</p>
        )}
      </section>
    </main>
  );
}

export default function MessagesPage() {
  return (
    <div className="min-h-screen bg-bg">
      <NavBar />
      <Suspense fallback={<p className="px-6 py-10 text-text-secondary">Ачаалж байна…</p>}>
        <Messenger />
      </Suspense>
    </div>
  );
}
