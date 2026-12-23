"use client";

import { useRef, useState, FormEvent } from "react";
import { api, ApiError, PublicProfile } from "@/lib/api";
import { useAuth } from "@/lib/auth-context";
import { resizeToBlob } from "@/lib/images";
import { Avatar } from "./Avatar";
import { Field } from "./Field";
import { Button } from "./Button";

const PRESETS = ["pharsa", "ling", "brody", "fredrin", "granger", "home"];
const BIO_MAX = 280;

interface Props {
  profile: PublicProfile;
  mlbb: { mlbbId: string; zoneId: string; inGameName: string } | null;
  onChanged: (p: PublicProfile) => void;
}

export function ProfileEditor({ profile, mlbb, onChanged }: Props) {
  const { token, refreshUser } = useAuth();
  const avatarInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);

  const [bio, setBio] = useState(profile.bio ?? "");
  const [ign, setIgn] = useState(mlbb?.inGameName ?? "");
  const [mlbbId, setMlbbId] = useState(mlbb?.mlbbId ?? "");
  const [zoneId, setZoneId] = useState(mlbb?.zoneId ?? "");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);

  async function run(label: string, action: () => Promise<PublicProfile | void>) {
    if (!token) return;
    setBusy(label);
    setError(null);
    setSaved(null);
    try {
      const updated = await action();
      if (updated) onChanged(updated);
      await refreshUser();
      setSaved("Хадгалагдлаа.");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : err instanceof Error ? err.message : "Алдаа гарлаа.");
    } finally {
      setBusy(null);
    }
  }

  async function onPickImage(kind: "avatar" | "cover", file: File | undefined) {
    if (!file || !token) return;
    if (!file.type.startsWith("image/")) return setError("Зөвхөн зураг сонгоно уу.");
    await run(kind, async () => {
      const blob = kind === "avatar" ? await resizeToBlob(file, 256, 256, 0.85) : await resizeToBlob(file, 1400, 400, 0.8);
      return api.auth.uploadImage(token, kind, blob);
    });
  }

  return (
    <section className="mt-6 space-y-8 rounded-2xl border border-primary/30 bg-surface p-6 sm:p-8">
      {/* Avatar */}
      <div>
        <h2 className="text-2xl font-bold text-text-primary">Profile picture</h2>
        <div className="mt-4 flex flex-wrap items-center gap-5">
          <Avatar name={profile.username} src={profile.avatarUrl} className="h-24 w-24 rounded-2xl text-4xl" />
          <input ref={avatarInput} type="file" accept="image/*" hidden onChange={(e) => onPickImage("avatar", e.target.files?.[0])} />
          <div className="flex gap-3">
            <button
              onClick={() => avatarInput.current?.click()}
              disabled={busy !== null}
              className="rounded-xl bg-gradient-to-r from-primary to-azure px-5 py-2.5 text-lg font-semibold text-white hover:brightness-110 disabled:opacity-50"
            >
              {busy === "avatar" ? "Uploading…" : "Upload"}
            </button>
            {profile.avatarUrl && (
              <button
                onClick={() => token && run("rm-avatar", () => api.auth.updateProfile(token, { removeAvatar: true }))}
                disabled={busy !== null}
                className="rounded-xl border border-primary/30 px-5 py-2.5 text-lg text-text-secondary hover:border-coral hover:text-coral disabled:opacity-50"
              >
                Remove
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Cover */}
      <div>
        <h2 className="text-2xl font-bold text-text-primary">Cover</h2>
        <ul className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {PRESETS.map((name) => {
            const value = `preset:${name}`;
            const active = profile.coverUrl === value;
            return (
              <li key={name}>
                <button
                  onClick={() => token && run("cover", () => api.auth.updateProfile(token, { coverUrl: value }))}
                  disabled={busy !== null}
                  aria-pressed={active}
                  aria-label={`Cover: ${name}`}
                  className={`block h-20 w-full overflow-hidden rounded-xl bg-cover bg-center ring-2 ${active ? "ring-azure" : "ring-transparent hover:ring-primary/60"}`}
                  style={{ backgroundImage: `url(/art/${name}.jpg)` }}
                />
              </li>
            );
          })}
        </ul>
        <input ref={coverInput} type="file" accept="image/*" hidden onChange={(e) => onPickImage("cover", e.target.files?.[0])} />
        <div className="mt-4 flex gap-3">
          <button
            onClick={() => coverInput.current?.click()}
            disabled={busy !== null}
            className="rounded-xl bg-gradient-to-r from-primary to-azure px-5 py-2.5 text-lg font-semibold text-white hover:brightness-110 disabled:opacity-50"
          >
            {busy === "cover" ? "Uploading…" : "Upload your own"}
          </button>
          {profile.coverUrl && (
            <button
              onClick={() => token && run("cover", () => api.auth.updateProfile(token, { coverUrl: null }))}
              disabled={busy !== null}
              className="rounded-xl border border-primary/30 px-5 py-2.5 text-lg text-text-secondary hover:border-primary disabled:opacity-50"
            >
              Reset to default
            </button>
          )}
        </div>
      </div>

      {/* Bio */}
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (token) run("bio", () => api.auth.updateProfile(token, { bio: bio.trim() || null }));
        }}
      >
        <h2 className="text-2xl font-bold text-text-primary">Bio</h2>
        <textarea
          value={bio}
          onChange={(e) => setBio(e.target.value.slice(0, BIO_MAX))}
          rows={3}
          placeholder="Өөрийгөө товч танилцуул…"
          aria-label="Bio"
          className="mt-4 w-full rounded-xl border border-primary/25 bg-bg/60 px-4 py-3 text-lg text-text-primary placeholder:text-text-secondary/50 focus:border-primary focus:outline-none"
        />
        <div className="mt-2 flex items-center justify-between">
          <span className="text-base text-text-secondary">{bio.length} / {BIO_MAX}</span>
          <div className="w-32">
            <Button type="submit" loading={busy === "bio"}>Save bio</Button>
          </div>
        </div>
      </form>

      {/* MLBB account */}
      <form
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          if (!token) return;
          run("mlbb", async () => {
            await api.auth.linkMlbb(token, { mlbbId: mlbbId.trim(), zoneId: zoneId.trim(), inGameName: ign.trim() });
          });
        }}
      >
        <h2 className="text-2xl font-bold text-text-primary">MLBB account</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <Field id="ign" label="In-game name" required maxLength={32} value={ign} onChange={(e) => setIgn(e.target.value)} />
          <Field id="mlbb-id" label="MLBB ID (5–15 digits)" required inputMode="numeric" pattern="\d{5,15}" value={mlbbId} onChange={(e) => setMlbbId(e.target.value)} />
          <Field id="zone-id" label="Zone ID (3–8 digits)" required inputMode="numeric" pattern="\d{3,8}" value={zoneId} onChange={(e) => setZoneId(e.target.value)} />
        </div>
        <div className="mt-4 w-40">
          <Button type="submit" loading={busy === "mlbb"}>Save account</Button>
        </div>
        <p className="mt-2 text-base text-text-secondary">MLBB ID болон Zone ID бусдад харагдахгүй.</p>
      </form>

      {error && <p role="alert" className="text-lg text-coral">{error}</p>}
      {saved && !error && <p role="status" className="text-lg text-teal">{saved}</p>}
    </section>
  );
}
