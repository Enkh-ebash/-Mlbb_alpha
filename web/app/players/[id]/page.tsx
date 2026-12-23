"use client";

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { NavBar } from "@/components/NavBar";
import { ProfileView } from "@/components/ProfileView";

export default function PlayerPage() {
  const { id } = useParams<{ id: string }>();
  const { token, loading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (!loading && !token) router.replace("/login");
  }, [loading, token, router]);

  return (
    <div className="min-h-screen bg-bg">
      <NavBar />
      {token && <ProfileView userId={id} />}
    </div>
  );
}
