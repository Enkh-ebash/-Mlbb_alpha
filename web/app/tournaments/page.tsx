"use client";

import { useEffect, useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { api, ApiError, TournamentSummary } from "@/lib/api";
import { STATUS_COLOR, STATUS_LABEL } from "@/lib/tournament-ui";
import { NavBar } from "@/components/NavBar";
import { Field } from "@/components/Field";
import { Button } from "@/components/Button";

export default function TournamentsPage() {
  const { token, user, loading } = useAuth();
  const router = useRouter();
  const [list, setList] = useState<TournamentSummary[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const isStaff = user?.role === "ADMIN" || user?.role === "MODERATOR";
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [maxTeams, setMaxTeams] = useState(8);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !token) router.replace("/login");
  }, [loading, token, router]);

  useEffect(() => {
    api.tournament
      .list()
      .then(setList)
      .catch(() => setError("Тэмцээний жагсаалтыг ачаалж чадсангүй."));
  }, []);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    if (!token) return;
    setCreating(true);
    setCreateError(null);
    try {
      const t = await api.tournament.create(token, {
        name,
        description: description || undefined,
        maxTeams,
      });
      router.push(`/tournaments/${t.id}`);
    } catch (err) {
      setCreateError(err instanceof ApiError ? err.message : "Тэмцээн үүсгэж чадсангүй.");
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="min-h-screen bg-bg">
      <NavBar />
      <main className="mx-auto max-w-4xl px-6 py-10">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="font-display text-3xl font-bold text-text-primary">Тэмцээнүүд</h1>
            <p className="mt-2 text-text-secondary">Багийн шигшээ (single elimination)</p>
          </div>
          {isStaff && (
            <button
              onClick={() => setShowForm((s) => !s)}
              className="rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-white hover:bg-primary/90"
            >
              {showForm ? "Болих" : "+ Тэмцээн үүсгэх"}
            </button>
          )}
        </div>

        {showForm && (
          <form onSubmit={handleCreate} className="mt-6 rounded-2xl border border-white/10 bg-surface p-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="t-name" label="Нэр" required minLength={3} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
              <Field
                id="t-max"
                label="Багийн дээд тоо (2–64)"
                type="number"
                min={2}
                max={64}
                required
                value={maxTeams}
                onChange={(e) => setMaxTeams(Number(e.target.value))}
              />
            </div>
            <div className="mt-4">
              <Field id="t-desc" label="Тайлбар (заавал биш)" maxLength={500} value={description} onChange={(e) => setDescription(e.target.value)} />
            </div>
            {createError && <p className="mt-3 text-sm text-coral">{createError}</p>}
            <div className="mt-4 max-w-xs">
              <Button type="submit" loading={creating}>Үүсгэх</Button>
            </div>
          </form>
        )}

        <div className="mt-8 space-y-3">
          {list === null && !error && <p className="text-text-secondary">Ачаалж байна…</p>}
          {error && <p className="text-coral">{error}</p>}
          {list?.length === 0 && <p className="text-text-secondary">Одоогоор тэмцээн алга.</p>}
          {list?.map((t) => (
            <Link
              key={t.id}
              href={`/tournaments/${t.id}`}
              className="flex items-center justify-between rounded-2xl border border-white/10 bg-surface p-5 hover:border-primary/40"
            >
              <div>
                <p className="font-display font-bold text-text-primary">{t.name}</p>
                <p className="mt-1 text-sm text-text-secondary">
                  {t._count.registrations} / {t.maxTeams} баг
                  {t.startsAt ? ` · ${new Date(t.startsAt).toLocaleDateString("mn-MN")}` : ""}
                </p>
              </div>
              <span className={`rounded-full border px-3 py-1 text-xs ${STATUS_COLOR[t.status]}`}>
                {STATUS_LABEL[t.status]}
              </span>
            </Link>
          ))}
        </div>
      </main>
    </div>
  );
}
