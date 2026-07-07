import Link from "next/link";
import { after } from "next/server";
import { EmptyState, Eyebrow, PageTitle } from "@/components/ui";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { refreshNewsIfStale } from "@/lib/news-refresh";
import { createClient } from "@/lib/supabase/server";
import type { NewsArticle } from "@/lib/types";

export const metadata = { title: "News" };
export const maxDuration = 60;

export default async function NewsPage({
  searchParams,
}: {
  searchParams: Promise<{ ticker?: string }>;
}) {
  const { ticker } = await searchParams;
  const activeTicker = ticker?.toUpperCase() ?? null;
  const supabase = await createClient();

  let query = supabase
    .from("news_articles")
    .select("*")
    .order("published_at", { ascending: false, nullsFirst: false })
    .limit(60);
  if (activeTicker) {
    query = query.contains("tickers", [activeTicker]);
  }

  const [{ data: articles }, { data: latest }] = await Promise.all([
    query,
    supabase
      .from("news_articles")
      .select("scraped_at")
      .order("scraped_at", { ascending: false })
      .limit(1),
  ]);

  const items = (articles ?? []) as NewsArticle[];

  // The daily cron is the baseline; opening a stale feed also kicks a
  // refresh in the background, after the response is sent. Next visit
  // sees the new stories.
  const lastScrapeIso = latest?.[0]?.scraped_at ?? null;
  after(() => refreshNewsIfStale(lastScrapeIso));

  // Filter chips: the tickers that actually appear in the current feed.
  const tickersInFeed = [
    ...new Set(items.flatMap((a) => a.tickers ?? [])),
  ].sort();

  return (
    <div>
      <PageTitle
        title="Market News"
        lede="Egyptian market headlines, summarized in our own words. Follow the source link for the full story."
      />

      {latest?.[0] && (
        <p className="data -mt-6 mb-8 text-xs text-muted">
          Last updated {fmtDateTime(latest[0].scraped_at)}
        </p>
      )}

      {(tickersInFeed.length > 0 || activeTicker) && (
        <div className="mb-10 flex flex-wrap items-center gap-2">
          <Link
            href="/news"
            className={`rounded-full border px-3.5 py-1 text-xs font-medium transition-colors ${
              !activeTicker
                ? "border-ink bg-ink text-paper"
                : "border-hairline text-muted hover:border-ink hover:text-ink"
            }`}
          >
            All
          </Link>
          {(activeTicker && !tickersInFeed.includes(activeTicker)
            ? [activeTicker, ...tickersInFeed]
            : tickersInFeed
          ).map((t) => (
            <Link
              key={t}
              href={`/news?ticker=${t}`}
              className={`data rounded-full border px-3.5 py-1 text-xs font-medium transition-colors ${
                activeTicker === t
                  ? "border-ink bg-ink text-paper"
                  : "border-hairline text-muted hover:border-ink hover:text-ink"
              }`}
            >
              {t}
            </Link>
          ))}
        </div>
      )}

      {items.length === 0 ? (
        <EmptyState title={activeTicker ? `Nothing tagged ${activeTicker} yet` : "No news yet"}>
          {activeTicker
            ? "Try the full feed — tagging is keyword-based and misses some stories."
            : "The news job hasn't run yet. Once the daily scrape completes, headlines will appear here."}
        </EmptyState>
      ) : (
        <ul className="divide-y divide-hairline border-t border-hairline">
          {items.map((a) => (
            <li key={a.id} className="py-8">
              <article className="max-w-3xl">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <Eyebrow>{a.source_name}</Eyebrow>
                  <span className="data text-xs text-muted">
                    {fmtDate(a.published_at)}
                  </span>
                  {a.tickers?.map((t) => (
                    <Link
                      key={t}
                      href={`/news?ticker=${t}`}
                      className="data text-xs font-medium text-ink underline decoration-hairline underline-offset-4 hover:decoration-ink"
                    >
                      {t}
                    </Link>
                  ))}
                </div>
                <h2 className="mt-2 font-display text-xl font-semibold leading-snug tracking-tight">
                  {a.headline}
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-muted">
                  {a.our_summary}
                </p>
                <a
                  href={a.source_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-3 inline-block text-sm font-medium underline decoration-hairline underline-offset-4 hover:decoration-ink"
                >
                  Read full article ↗
                </a>
              </article>
            </li>
          ))}
        </ul>
      )}

      <p className="mt-10 text-xs text-muted">
        Summaries are AI-generated in our own words — always check the original
        source for full context.
      </p>
    </div>
  );
}
