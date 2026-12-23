"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { NavBar } from "@/components/NavBar";
import { ProfileView } from "@/components/ProfileView";

export default function ProfilePage() {
  const { token, user, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !token) router.replace("/login");
  }, [loading, token, router]);

  return (
    <div className="min-h-screen bg-bg">
      <NavBar />
      {user ? (
        <ProfileView userId={user.id} />
      ) : (
        <p className="mx-auto max-w-4xl px-6 py-16 text-xl text-text-secondary">Ачаалж байна…</p>
      )}
    </div>
  );
}
