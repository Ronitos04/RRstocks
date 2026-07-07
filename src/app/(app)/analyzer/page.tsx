import Link from "next/link";
import { PageTitle, Eyebrow, EmptyState } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import { fmtDateTime } from "@/lib/format";
import type { ChartAnalysis, Ticker } from "@/lib/types";
import { AnalyzerForm } from "./analyzer-form";

export const metadata = { title: "Chart Analyzer" };

export default async function AnalyzerPage() {
  const supabase = await createClient();

  const [{ data: tickers }, { data: history }] = await Promise.all([
    supabase
      .from("tickers")
      .select("*")
      .eq("active", true)
      .order("symbol"),
    supabase
      .from("chart_analyses")
      .select("id, ticker, verdict, risk_label, created_at")
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  const analyses = (history ?? []) as Pick<
    ChartAnalysis,
    "id" | "ticker" | "verdict" | "risk_label" | "created_at"
  >[];

  return (
    <div>
      <PageTitle
        title="Chart Analyzer"
        lede="Upload chart screenshots of a stock across five timeframes. You get one structured technical read: verdict, key levels, and what would prove it wrong."
      />

      <AnalyzerForm tickers={(tickers ?? []) as Ticker[]} />

      <section className="mt-20">
        <Eyebrow className="mb-4">Past analyses</Eyebrow>
        {analyses.length === 0 ? (
          <EmptyState title="No analyses yet">
            Your past chart reads will collect here, so you can track how a
            stock&apos;s picture changes over time.
          </EmptyState>
        ) : (
          <ul className="divide-y divide-hairline border-y border-hairline">
            {analyses.map((a) => (
              <li key={a.id}>
                <Link
                  href={`/analyzer/${a.id}`}
                  className="flex items-baseline justify-between gap-4 py-3.5 transition-colors hover:bg-soft"
                >
                  <span className="data text-sm font-semibold">{a.ticker}</span>
                  <span className="flex items-baseline gap-6">
                    <span className="text-xs capitalize text-muted">
                      {a.risk_label} risk
                    </span>
                    <span className="data text-sm font-semibold uppercase tracking-wider">
                      {a.verdict}
                    </span>
                    <span className="data hidden text-xs text-muted sm:inline">
                      {fmtDateTime(a.created_at)}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
