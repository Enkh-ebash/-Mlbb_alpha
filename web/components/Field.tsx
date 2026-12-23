"use client";

import { InputHTMLAttributes, ReactNode, useState } from "react";
import { EyeIcon, EyeOffIcon } from "./icons";

interface FieldProps extends InputHTMLAttributes<HTMLInputElement> {
  label: string;
  icon?: ReactNode;
}

export function Field({ label, id, icon, type, className = "", ...rest }: FieldProps) {
  const [shown, setShown] = useState(false);
  const isPassword = type === "password";

  return (
    <label htmlFor={id} className="block">
      <span className="mb-2 block text-base text-text-secondary">{label}</span>
      <span className="relative block">
        {icon && (
          <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-xl text-text-secondary">{icon}</span>
        )}
        <input
          id={id}
          type={isPassword && shown ? "text" : type}
          className={`w-full rounded-xl border border-primary/25 bg-bg/60 py-3.5 text-lg text-text-primary placeholder:text-text-secondary/50 focus:border-primary focus:outline-none ${icon ? "pl-12" : "pl-4"} ${isPassword ? "pr-12" : "pr-4"} ${className}`}
          {...rest}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShown((s) => !s)}
            aria-label={shown ? "Нууц үг нуух" : "Нууц үг харуулах"}
            className="absolute right-4 top-1/2 -translate-y-1/2 text-xl text-text-secondary hover:text-text-primary"
          >
            {shown ? <EyeOffIcon /> : <EyeIcon />}
          </button>
        )}
      </span>
    </label>
  );
}
