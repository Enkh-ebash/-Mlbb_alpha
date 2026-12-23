"use client";

import { useState, FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth-context";
import { Field } from "@/components/Field";
import { Button } from "@/components/Button";
import { AuthLayout } from "@/components/AuthLayout";
import { LockIcon, MailIcon, UserIcon } from "@/components/icons";
import { ApiError } from "@/lib/api";

export default function RegisterPage() {
  const { register } = useAuth();
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await register(username, email, password);
      router.push("/dashboard");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? "Бүртгэл амжилтгүй боллоо — нэр эсвэл имэйл ашиглагдсан байж магадгүй."
          : "Сервертэй холбогдож чадсангүй."
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthLayout title="Register">
      <form onSubmit={handleSubmit} className="mt-8 space-y-5">
        <Field id="username" label="Username" icon={<UserIcon />} autoComplete="username" required minLength={3} maxLength={24} value={username} onChange={(e) => setUsername(e.target.value)} />
        <Field id="email" label="Email" type="email" icon={<MailIcon />} placeholder="example@mail.com" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <Field id="password" label="Password (8+ тэмдэгт)" type="password" icon={<LockIcon />} placeholder="********" autoComplete="new-password" required minLength={8} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} />

        {error && <p role="alert" className="text-base text-coral">{error}</p>}

        <Button type="submit" loading={submitting} className="uppercase">Create account</Button>

        <p className="pt-2 text-center text-lg text-text-secondary">
          Already have an account?{" "}
          <Link href="/login" className="text-primary hover:underline">Sign In</Link>
        </p>
      </form>
    </AuthLayout>
  );
}
