"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { Field } from "@/components/Field";
import { Button } from "@/components/Button";
import { AuthLayout } from "@/components/AuthLayout";
import { LockIcon, LogInIcon, MailIcon } from "@/components/icons";
import { ApiError } from "@/lib/api";

export default function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(email, password);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? "Имэйл эсвэл нууц үг буруу байна." : "Сервертэй холбогдож чадсангүй.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Sign In">
      <form onSubmit={handleSubmit} className="mt-8 space-y-5">
        <Field id="email" label="Email" type="email" icon={<MailIcon />} placeholder="example@mail.com" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field id="password" label="Password" type="password" icon={<LockIcon />} placeholder="********" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />

        {error && <p role="alert" className="text-base text-coral">{error}</p>}

        <Button type="submit" loading={submitting} className="uppercase">
          <LogInIcon /> Sign In
        </Button>

        <p className="pt-2 text-center text-lg text-text-secondary">
          Don&apos;t have an account?{" "}
          <Link href="/register" className="text-primary hover:underline">Register</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
