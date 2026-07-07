import { createAdminClient } from "@/lib/supabase/admin";
import { createGroq, extractJson, TEXT_MODEL, withRetry } from "@/lib/groq";
import { fetchFeed, NEWS_SOURCES, tagTickers } from "@/lib/news";

/**
 * The news pipeline, callable from the daily cron AND opportunistically when
 * someone opens the feed and it's stale. Fetch feeds -> drop seen URLs ->
 * one Groq pass that summarizes in our own words, translates Arabic
 * headlines to English, filters to Egypt-relevant business stories, and
 * flags near-duplicates -> insert.
 */
const STALE_AFTER_MS = 6 * 60 * 60 * 1000;

/**
 * Background-refresh entry point for page views (via next/server `after`):
 * only fetches when the feed is older than the staleness window.
 */
export async function refreshNewsIfStale(lastScrapeIso: string | null) {
  const lastScrape = lastScrapeIso ? new Date(lastScrapeIso).getTime() : 0;
  if (Date.now() - lastScrape <= STALE_AFTER_MS) return;
  try {
    await refreshNews();
  } catch (err) {
    console.error("news: background refresh failed", err);
  }
}

export async function refreshNews(): Promise<
  { inserted: number; fetched?: number; note?: string } | { error: string }
> {
  const supabase = createAdminClient();

  const feeds = await Promise.all(NEWS_SOURCES.map(fetchFeed));
  const items = feeds.flat();
  if (items.length === 0) {
    return { inserted: 0, note: "No feed items fetched" };
  }

  const { data: existing } = await supabase
    .from("news_articles")
    .select("source_url, headline")
    .order("scraped_at", { ascending: false })
    .limit(500);
  const seenUrls = new Set((existing ?? []).map((e) => e.source_url));
  const recentHeadlines = (existing ?? []).slice(0, 60).map((e) => e.headline);

  const fresh = items.filter((i) => !seenUrls.has(i.link)).slice(0, 25);
  if (fresh.length === 0) {
    return { inserted: 0, note: "Nothing new" };
  }

  const { data: tickerRows } = await supabase
    .from("tickers")
    .select("symbol, company_name")
    .eq("active", true)
    .not("sector", "eq", "Mutual Fund");
  const tickers = tickerRows ?? [];

  const prompt = `You process news for an Egyptian Exchange (EGX) market app whose readers care about Egyptian companies, the EGX, and the Egyptian economy. Below are ${fresh.length} new articles (title + feed snippet, some in Arabic) and a list of recently published headlines.

New articles:
${fresh
  .map(
    (i, idx) =>
      `[${idx}] source=${i.sourceName}\ntitle: ${i.title}\nsnippet: ${i.description}`
  )
  .join("\n\n")}

Recently published headlines (for duplicate detection):
${recentHeadlines.map((h) => `- ${h}`).join("\n")}

For each new article, respond in ONLY this JSON shape:
{
  "articles": [
    {
      "index": <number matching [index] above>,
      "headline_en": "the headline in clear English — translate faithfully if the original is Arabic, keep as-is if already English",
      "summary": "2-3 sentences IN YOUR OWN WORDS in English. Never copy the snippet verbatim.",
      "tickers": ["EGX ticker symbols clearly related, uppercase, [] if none"],
      "relevant": <true if about Egyptian companies, the EGX, banking, or the Egyptian economy/markets; false for sports, celebrity, crime, weather, or foreign stories with no Egyptian business angle>,
      "duplicate": <true if this covers the same story as a recent headline or a lower-indexed new article>
    }
  ]
}
Known EGX tickers: ${tickers
    .slice(0, 120)
    .map((t) => t.symbol)
    .join(", ")}. Only use tickers from this list.`;

  let results: Map<
    number,
    { headline: string; summary: string; tickers: string[]; keep: boolean }
  >;
  try {
    const groq = createGroq();
    const completion = await withRetry(() =>
      groq.chat.completions.create({
        model: TEXT_MODEL,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: prompt }],
      })
    );
    const parsed = extractJson(
      completion.choices[0]?.message?.content ?? ""
    ) as {
      articles?: {
        index: number;
        headline_en?: string;
        summary: string;
        tickers?: string[];
        relevant?: boolean;
        duplicate?: boolean;
      }[];
    };
    results = new Map(
      (parsed.articles ?? []).map((a) => [
        a.index,
        {
          headline: String(a.headline_en ?? "").trim(),
          summary: String(a.summary ?? ""),
          tickers: Array.isArray(a.tickers) ? a.tickers.map(String) : [],
          keep: Boolean(a.relevant) && !a.duplicate,
        },
      ])
    );
  } catch (err) {
    console.error("news-refresh: Groq summarization failed", err);
    return { error: "Summarization unavailable; will retry next run" };
  }

  const validSymbols = new Set(tickers.map((t) => t.symbol));
  const rows = fresh.flatMap((item, idx) => {
    const r = results.get(idx);
    if (!r || !r.summary || !r.keep) return [];
    const modelTags = r.tickers.filter((t) => validSymbols.has(t));
    const keywordTags = tagTickers(`${item.title} ${item.description}`, tickers);
    const tags = [...new Set([...modelTags, ...keywordTags])];
    return [
      {
        tickers: tags.length ? tags : null,
        headline: r.headline || item.title,
        our_summary: r.summary,
        source_name: item.sourceName,
        source_url: item.link,
        published_at: item.publishedAt,
      },
    ];
  });

  if (rows.length === 0) {
    return { inserted: 0, note: "Nothing relevant or new" };
  }

  const { error } = await supabase
    .from("news_articles")
    .upsert(rows, { onConflict: "source_url", ignoreDuplicates: true });
  if (error) {
    console.error("news-refresh: insert failed", error);
    return { error: error.message };
  }

  return { inserted: rows.length, fetched: items.length };
}
