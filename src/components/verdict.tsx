import type { GuidanceLabel, RiskLabel, Verdict } from "@/lib/types";
import { GUIDANCE_LABELS } from "@/lib/types";

/**
 * The signature element: analyses resolve into a stamp-like black block.
 * Buy/sell direction is carried by a thin edge of color only.
 */
export function VerdictStamp({ verdict }: { verdict: Verdict }) {
  const edge =
    verdict === "buy"
      ? "border-l-up"
      : verdict === "sell" || verdict === "avoid"
        ? "border-l-down"
        : "border-l-muted";
  return (
    <div
      className={`stamp-in inline-flex items-baseline gap-3 border-l-4 ${edge} bg-ink px-6 py-4 text-paper`}
    >
      <span className="font-display text-3xl font-bold uppercase tracking-[0.18em] sm:text-4xl">
        {verdict}
      </span>
    </div>
  );
}

export function RiskBadge({
  risk,
}: {
  risk: RiskLabel;
}) {
  const dots = { low: 1, medium: 2, high: 3 }[risk];
  return (
    <span className="inline-flex items-center gap-2 text-sm">
      <span className="flex gap-1" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span
            key={i}
            className={`h-1.5 w-1.5 rounded-full ${i <= dots ? "bg-ink" : "bg-hairline"}`}
          />
        ))}
      </span>
      <span className="font-medium capitalize">{risk} risk</span>
    </span>
  );
}

export function GuidanceChip({ label }: { label: GuidanceLabel }) {
  const tone =
    label === "consider_adding"
      ? "text-up border-up/40"
      : label === "consider_selling" || label === "consider_trimming"
        ? "text-down border-down/40"
        : "text-ink border-hairline";
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full border px-3 py-1 text-xs font-medium ${tone}`}
    >
      {GUIDANCE_LABELS[label]}
    </span>
  );
}

export function ChangeCell({ value }: { value: number | null }) {
  if (value === null) return <span className="data text-muted">—</span>;
  const tone = value > 0 ? "text-up" : value < 0 ? "text-down" : "text-muted";
  const sign = value > 0 ? "+" : "";
  return (
    <span className={`data ${tone}`}>
      {sign}
      {value.toFixed(2)}%
    </span>
  );
}
