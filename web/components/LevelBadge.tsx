import { getLevel, levelColor } from "@/lib/rank";

interface LevelBadgeProps {
  mmr: number;
  size?: "sm" | "lg" | "xl";
}

const DIM = { sm: "h-8 w-8 text-lg", lg: "h-14 w-14 text-3xl", xl: "h-24 w-24 text-5xl" } as const;

export function LevelBadge({ mmr, size = "sm" }: LevelBadgeProps) {
  const level = getLevel(mmr);
  const color = levelColor(level);
  return (
    <div
      className={`flex ${DIM[size]} items-center justify-center rounded-xl font-display font-bold text-bg`}
      style={{ backgroundColor: color, boxShadow: `0 0 24px ${color}55` }}
      title={`Level ${level} · ${mmr} MMR`}
    >
      {level}
    </div>
  );
}
