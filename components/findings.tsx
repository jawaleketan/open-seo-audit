import type { Finding } from "@/lib/types";

const STYLES: Record<Finding["status"], { label: string; ring: string; text: string; dot: string }> = {
  pass: { label: "Pass", ring: "border-emerald-400/30", text: "text-emerald-300", dot: "bg-emerald-400" },
  warn: { label: "Improve", ring: "border-amber-400/30", text: "text-amber-300", dot: "bg-amber-400" },
  fail: { label: "Missing", ring: "border-red-400/30", text: "text-red-300", dot: "bg-red-400" },
};

export function Findings({ findings }: { findings: Finding[] }) {
  // Largest recoverable points first, so the top of the list is the work worth doing.
  const sorted = [...findings].sort(
    (a, b) => b.maxPoints - b.points - (a.maxPoints - a.points),
  );

  return (
    <ul className="space-y-3">
      {sorted.map((finding) => {
        const style = STYLES[finding.status];
        return (
          <li key={finding.id} className={`rounded-xl border ${style.ring} bg-panel p-4`}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className={`h-2 w-2 rounded-full ${style.dot}`} aria-hidden="true" />
                <h3 className="font-medium">{finding.title}</h3>
                <span className={`text-xs font-medium ${style.text}`}>{style.label}</span>
              </div>
              <span className="font-mono text-xs text-muted">
                {finding.points}/{finding.maxPoints} pts
              </span>
            </div>
            <p className="mt-2 text-sm text-ink/70">{finding.evidence}</p>
            <p className="mt-2 text-sm text-ink/90">
              <span className="text-muted">Fix: </span>
              {finding.fix}
            </p>
          </li>
        );
      })}
    </ul>
  );
}
