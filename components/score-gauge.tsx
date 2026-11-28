const RADIUS = 56;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function ScoreGauge({ score, band }: { score: number; band: string }) {
  const clamped = Math.max(0, Math.min(100, score));
  const offset = CIRCUMFERENCE - (clamped / 100) * CIRCUMFERENCE;
  const stroke = clamped >= 75 ? "#6ee7b7" : clamped >= 45 ? "#fbbf24" : "#f87171";

  return (
    <div className="flex items-center gap-5">
      <div className="relative h-36 w-36 shrink-0">
        <svg viewBox="0 0 128 128" className="h-full w-full -rotate-90" role="img" aria-label={`AI readiness score ${clamped} out of 100`}>
          <circle cx="64" cy="64" r={RADIUS} fill="none" stroke="#1d2230" strokeWidth="10" />
          <circle
            cx="64"
            cy="64"
            r={RADIUS}
            fill="none"
            stroke={stroke}
            strokeWidth="10"
            strokeLinecap="round"
            strokeDasharray={CIRCUMFERENCE}
            strokeDashoffset={offset}
            className="transition-all duration-700"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-4xl font-semibold tabular-nums">{clamped}</span>
          <span className="text-[11px] uppercase tracking-widest text-muted">of 100</span>
        </div>
      </div>
      <div>
        <p className="text-sm uppercase tracking-widest text-muted">AI readiness</p>
        <p className="mt-1 text-2xl font-semibold capitalize">{band}</p>
      </div>
    </div>
  );
}
