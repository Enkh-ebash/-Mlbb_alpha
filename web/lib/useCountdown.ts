"use client";

import { useEffect, useRef, useState } from "react";

/**
 * Seconds left until `deadline`, measured against the SERVER clock (serverNow comes with every poll),
 * so a wrong clock on the player's computer cannot make the timer lie.
 */
export function useCountdown(deadline: string | null | undefined, serverNow: string | undefined): number | null {
  const offsetRef = useRef(0);
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    if (serverNow) offsetRef.current = new Date(serverNow).getTime() - Date.now();
    if (!deadline) {
      setLeft(null);
      return;
    }
    const calc = () => Math.max(0, Math.ceil((new Date(deadline).getTime() - (Date.now() + offsetRef.current)) / 1000));
    setLeft(calc());
    const t = setInterval(() => setLeft(calc()), 250);
    return () => clearInterval(t);
  }, [deadline, serverNow]);

  return left;
}
