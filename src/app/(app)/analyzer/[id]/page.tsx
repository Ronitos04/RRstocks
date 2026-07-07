import Link from "next/link";
import { notFound } from "next/navigation";
import { InlineDisclaimer } from "@/components/disclaimer";
import { Eyebrow } from "@/components/ui";
import { RiskBadge, VerdictStamp } from "@/components/verdict";
import { fmtDateTime } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import {
  TIMEFRAMES,
  TIMEFRAME_LABELS,
  type ChartAnalysis,
  type Timeframe,
} from "@/lib/types";

export const metadata = { title: "Analysis" };

export default async function AnalysisPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const supabase = await createClient();

  const { data } = await supabase
    .from("chart_analyses")
    .select("*")
    .eq("id", id)
    .maybeSingle();

  if (!data) notFound();
  const analysis = data as ChartAnalysis;

  const [{ data: ticker }, images] = await Promise.all([
    supabase
      .from("tickers")
      .select("company_name, company_name_ar")
      .eq("symbol", analysis.ticker)
      .maybeSingle(),
    Promise.all(
      TIMEFRAMES.filter((tf) => analysis.image_refs[tf]).map(async (tf) => {
        const { data: signed } = await supabase.storage
          .from("uploads")
          .createSignedUrl(analysis.image_refs[tf]!, 3600);
        return { tf, url: signed?.signedUrl ?? null };
      })
    ),
  ]);

  const uploadedTfs = TIMEFRAMES.filter(
    (tf) => analysis.image_refs[tf] || analysis.per_timeframe_notes[tf]
  );

  return (
    <div className="max-w-3xl">
      <Link href="/analyzer" className="text-sm text-muted hover:text-ink">
        ← Chart Analyzer
      </Link>

      <header className="mt-6">
        {ticker?.company_name_ar && (
          <p className="text-sm text-muted" dir="rtl">
            {ticker.company_name_ar}
          </p>
        )}
        <h1 className="mt-1 font-display text-4xl font-semibold tracking-tight">
          <span className="data">{analysis.ticker}</span>
          {ticker?.company_name && (
            <span className="ml-4 text-2xl font-normal text-muted">
              {ticker.company_name}
            </span>
          )}
        </h1>
        <p className="data mt-2 text-xs text-muted">
          Charts uploaded {fmtDateTime(analysis.created_at)} — the read
          reflects that moment, not live prices.
        </p>
      </header>

      <section className="mt-10 flex flex-wrap items-center gap-x-10 gap-y-4">
        <VerdictStamp verdict={analysis.verdict} />
        <div>
          <RiskBadge risk={analysis.risk_label} />
          {analysis.risk_reason && (
            <p className="mt-1 max-w-sm text-sm text-muted">
              {analysis.risk_reason}
            </p>
          )}
        </div>
      </section>

      <section className="mt-10 grid gap-px overflow-hidden rounded-xl border border-hairline bg-hairline sm:grid-cols-3">
        {[
          ["Support", analysis.key_levels.support],
          ["Resistance", analysis.key_levels.resistance],
          ["Invalidation", analysis.invalidation_note || "—"],
        ].map(([label, value]) => (
          <div key={label} className="bg-paper p-5">
            <Eyebrow>{label}</Eyebrow>
            <p className="data mt-2 text-sm leading-relaxed">{value}</p>
          </div>
        ))}
      </section>

      {(analysis.key_levels.buy_zone || analysis.key_levels.entry_signal) && (
        <section className="mt-10">
          <Eyebrow className="mb-3">If you were to buy</Eyebrow>
          <div className="overflow-hidden rounded-xl border border-ink">
            <dl className="divide-y divide-hairline">
              {[
                ["Buy zone", analysis.key_levels.buy_zone],
                ["Wait for", analysis.key_levels.entry_signal],
                [
                  "Targets",
                  analysis.key_levels.targets?.filter(Boolean).join("  →  "),
                ],
                ["Stop loss", analysis.key_levels.stop_loss],
              ]
                .filter(([, v]) => v)
                .map(([label, value]) => (
                  <div
                    key={label as string}
                    className="grid gap-1 px-5 py-3.5 sm:grid-cols-[7rem_1fr]"
                  >
                    <dt className="text-sm font-medium">{label}</dt>
                    <dd className="data text-sm leading-relaxed">{value}</dd>
                  </div>
                ))}
            </dl>
          </div>
          <p className="mt-2 text-xs text-muted">
            A conditional plan read off the charts you uploaded — not a
            recommendation to enter. Levels age quickly; re-run with fresh
            charts before acting.
          </p>
        </section>
      )}

      <section className="mt-10">
        <Eyebrow className="mb-3">Summary</Eyebrow>
        <p className="text-base leading-relaxed">{analysis.summary_text}</p>
      </section>

      <section className="mt-10">
        <Eyebrow className="mb-3">By timeframe</Eyebrow>
        <ul className="divide-y divide-hairline border-y border-hairline">
          {uploadedTfs.map((tf: Timeframe) => (
            <li key={tf} className="grid gap-1 py-4 sm:grid-cols-[7rem_1fr]">
              <span className="text-sm font-medium">{TIMEFRAME_LABELS[tf]}</span>
              <span className="text-sm leading-relaxed text-muted">
                {analysis.per_timeframe_notes[tf] ?? "No note returned."}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {images.some((i) => i.url) && (
        <section className="mt-10">
          <Eyebrow className="mb-3">Charts as submitted</Eyebrow>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {images.map(
              ({ tf, url }) =>
                url && (
                  <figure key={tf}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={url}
                      alt={`${TIMEFRAME_LABELS[tf]} chart for ${analysis.ticker}`}
                      className="w-full rounded-lg border border-hairline"
                    />
                    <figcaption className="mt-1 text-xs text-muted">
                      {TIMEFRAME_LABELS[tf]}
                    </figcaption>
                  </figure>
                )
            )}
          </div>
        </section>
      )}

      <div className="mt-12">
        <InlineDisclaimer />
      </div>
    </div>
  );
}
