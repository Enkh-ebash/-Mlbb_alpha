import type { ReactNode } from "react";
import { NavBar } from "./NavBar";
import { ArtBackground } from "./ArtBackground";
import { GamepadIcon } from "./icons";

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="relative min-h-screen bg-bg">
      <NavBar />
      <ArtBackground />
      <main className="relative z-10 mx-auto flex max-w-xl flex-col items-center px-6 py-14">
        <h1 className="flex items-center gap-4 bg-gradient-to-r from-azure to-primary bg-clip-text font-display text-5xl font-bold tracking-wide text-transparent">
          <GamepadIcon className="text-azure" style={{ fontSize: "1.1em" }} />
          MLBB ESPORTS
        </h1>
        <p className="mt-3 text-xl text-text-secondary">Professional Mobile Legends Player</p>

        <div className="mt-10 w-full rounded-3xl border border-primary/30 bg-surface/85 p-8 shadow-[0_0_60px_rgba(139,92,246,0.15)] backdrop-blur sm:p-10">
          <h2 className="text-center font-display text-3xl font-bold uppercase text-text-primary">{title}</h2>
          {children}
        </div>
      </main>
    </div>
  );
}
