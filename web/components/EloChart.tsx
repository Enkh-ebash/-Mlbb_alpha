import type { EloPoint } from "@/lib/api";

/** Dependency-free line chart of a player's Elo after each match (oldest → newest). */
export function EloChart({ points }: { points: EloPoint[] }) {
  if (points.length === 0) {
    return <p className="text-lg text-text-secondary">Elo түүх харуулахад тоглолт дутуу байна.</p>;
  }

  const values = [points[0].eloBefore, ...points.map((p) => p.eloAfter)];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const pad = Math.max(10, Math.round((max - min) * 0.15));
  const lo = min - pad;
  const hi = max + pad;
  const W = 640;
  const H = 180;
  const x = (i: number) => (values.length === 1 ? W / 2 : (i / (values.length - 1)) * (W - 20) + 10);
  const y = (v: number) => H - 10 - ((v - lo) / (hi - lo)) * (H - 20);

  const line = values.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
  const area = `10,${H - 10} ${line} ${x(values.length - 1).toFixed(1)},${H - 10}`;
  const last = values[values.length - 1];
  const up = last >= values[0];

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-baseline gap-x-6 gap-y-1 text-lg">
        <span className="text-text-secondary">Дээд: <b className="text-text-primary">{max}</b></span>
        <span className="text-text-secondary">Доод: <b className="text-text-primary">{min}</b></span>
        <span className={up ? "text-teal" : "text-coral"}>
          {up ? "+" : ""}{last - values[0]} сүүлийн {points.length} тоглолтод
        </span>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={`Elo график: ${values[0]}-оос ${last} хүртэл`}>
        <defs>
          <linearGradient id="eloFill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="#8B5CF6" stopOpacity="0.45" />
            <stop offset="100%" stopColor="#8B5CF6" stopOpacity="0" />
          </linearGradient>
        </defs>
        <polygon points={area} fill="url(#eloFill)" />
        <polyline points={line} fill="none" stroke="#8B5CF6" strokeWidth="3" strokeLinejoin="round" strokeLinecap="round" />
        {values.map((v, i) => (
          <circle key={i} cx={x(i)} cy={y(v)} r={i === values.length - 1 ? 5 : 3} fill={i === values.length - 1 ? "#3B82F6" : "#8B5CF6"} />
        ))}
      </svg>
    </div>
  );
}
