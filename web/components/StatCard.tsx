interface StatCardProps {
  label: string;
  value: string | number;
  accent?: "primary" | "teal" | "gold" | "coral";
}

const accentText: Record<NonNullable<StatCardProps["accent"]>, string> = {
  primary: "text-magenta",
  teal: "text-teal",
  gold: "text-gold",
  coral: "text-coral",
};

export function StatCard({ label, value, accent = "primary" }: StatCardProps) {
  return (
    <div className="rounded-2xl border border-white/10 bg-surface/80 p-5 backdrop-blur">
      <div className={`font-display text-3xl font-bold ${accentText[accent]}`}>{value}</div>
      <div className="mt-1 text-sm text-text-secondary">{label}</div>
    </div>
  );
}
