"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { api, PlayerLite } from "@/lib/api";
import { Avatar } from "./Avatar";

interface Props {
  /** Called when a player is picked. Default: open their profile. */
  onPick?: (p: PlayerLite) => void;
  placeholder?: string;
}

export function PlayerSearch({ onPick, placeholder = "Search players…" }: Props) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [results, setResults] = useState<PlayerLite[] | null>(null);

  useEffect(() => {
    if (q.trim().length < 2) {
      setResults(null);
      return;
    }
    let stale = false;
    const t = setTimeout(() => {
      api.auth
        .search(q.trim())
        .then((r) => !stale && setResults(r))
        .catch(() => !stale && setResults([]));
    }, 300);
    return () => {
      stale = true;
      clearTimeout(t);
    };
  }, [q]);

  function pick(p: PlayerLite) {
    setQ("");
    setResults(null);
    if (onPick) onPick(p);
    else router.push(`/players/${p.id}`);
  }

  return (
    <div className="relative w-full max-w-sm">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="w-full rounded-xl border border-primary/25 bg-bg/60 px-4 py-2.5 text-lg text-text-primary placeholder:text-text-secondary/60 focus:border-primary focus:outline-none"
      />
      {results && (
        <ul className="absolute z-20 mt-2 w-full overflow-hidden rounded-xl border border-primary/25 bg-surface shadow-xl">
          {results.length === 0 && <li className="px-4 py-3 text-text-secondary">Тоглогч олдсонгүй.</li>}
          {results.map((p) => (
            <li key={p.id}>
              <button onClick={() => pick(p)} className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-surface-variant">
                <Avatar name={p.username} src={p.avatarUrl} className="h-9 w-9 rounded-lg" />
                <span className="flex-1 truncate text-lg text-text-primary">{p.username}</span>
                <span className="text-base text-text-secondary">{p.eloRating}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
