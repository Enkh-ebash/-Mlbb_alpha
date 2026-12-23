"use client";

import { ButtonHTMLAttributes } from "react";

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "filled" | "outline";
  loading?: boolean;
}

export function Button({ variant = "filled", loading = false, className = "", children, disabled, ...rest }: ButtonProps) {
  const base =
    "flex w-full items-center justify-center gap-2 rounded-xl px-6 py-3.5 font-body text-lg font-semibold transition disabled:cursor-not-allowed disabled:opacity-50";
  const styles =
    variant === "filled"
      ? "bg-gradient-to-r from-primary to-azure text-white hover:brightness-110"
      : "border border-primary/30 bg-surface text-primary hover:border-primary hover:bg-surface-variant";

  return (
    <button className={`${base} ${styles} ${className}`} disabled={disabled || loading} {...rest}>
      {loading ? "Уншиж байна…" : children}
    </button>
  );
}
