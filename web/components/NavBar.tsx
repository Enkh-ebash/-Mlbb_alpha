"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth-context";

const NAV_ITEMS = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/leaderboard", label: "Leaderboard" },
  { href: "/matchmaking", label: "Matchmaking" },
  { href: "/tournaments", label: "Tournaments" },
  { href: "/clans", label: "Clans" },
  { href: "/heroes", label: "Heroes" },
  { href: "/friends", label: "Friends" },
  { href: "/messages", label: "Messages" },
  { href: "/profile", label: "Profile" },
];

export function NavBar() {
  const pathname = usePathname();
  const { user, loading, logout } = useAuth();
  const isStaff = user?.role === "ADMIN" || user?.role === "MODERATOR";
  const items = isStaff ? [...NAV_ITEMS, { href: "/admin", label: "Admin" }] : NAV_ITEMS;

  return (
    <header className="sticky top-0 z-30 border-b border-primary/15 bg-surface/90 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-3">
        <Link href={user ? "/dashboard" : "/"} className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-to-br from-primary to-azure font-display text-xl font-bold text-white">
            M
          </span>
          <span className="font-display text-2xl font-bold text-text-primary">MLBB Mongolia</span>
        </Link>

        <nav className="hidden items-center gap-1 xl:flex" aria-label="Үндсэн цэс">
          {items.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`rounded-xl px-5 py-2.5 text-lg transition-colors ${
                  active ? "bg-surface-variant text-text-primary ring-1 ring-primary/40" : "text-text-secondary hover:text-text-primary"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              <span className="hidden text-lg text-text-secondary sm:inline">{user.username}</span>
              <button
                onClick={logout}
                className="rounded-xl border border-primary/30 px-4 py-2 text-lg text-text-primary hover:border-coral hover:text-coral"
              >
                Sign Out
              </button>
            </>
          ) : (
            !loading && (
              <Link
                href="/login"
                className="rounded-xl bg-gradient-to-r from-primary to-azure px-6 py-2.5 text-lg font-semibold text-white hover:brightness-110"
              >
                Sign In
              </Link>
            )
          )}
        </div>
      </div>

      {/* Small screens: the same links as a scrollable row */}
      <nav className="flex gap-1 overflow-x-auto px-4 pb-3 xl:hidden" aria-label="Үндсэн цэс (жижиг дэлгэц)">
        {items.map((item) => {
          const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`shrink-0 rounded-lg px-4 py-2 text-lg ${active ? "bg-surface-variant text-text-primary ring-1 ring-primary/40" : "text-text-secondary"}`}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>
    </header>
  );
}
