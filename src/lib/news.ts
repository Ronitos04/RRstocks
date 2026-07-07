/**
 * News source registry + a dependency-free RSS parser.
 *
 * Sources are public RSS feeds only — no paywalled or login-gated content,
 * and article bodies are never stored verbatim (we keep headline + our own
 * AI summary + a link out). A dead feed just gets skipped, so edit freely.
 */
export type NewsSource = {
  name: string;
  feedUrl: string;
};

// Verified working July 2026. Tried and dead: Amwal Al Ghad + Al Mal (feeds
// return HTML/404), Mubasher RSS (500), Asharq Business (bot-walled).
export const NEWS_SOURCES: NewsSource[] = [
  { name: "Enterprise", feedUrl: "https://enterprise.news/feed/" },
  { name: "Daily News Egypt", feedUrl: "https://www.dailynewsegypt.com/feed/" },
  { name: "Youm7 اقتصاد", feedUrl: "https://www.youm7.com/rss/SectionRss?SectionID=297" },
];

export type FeedItem = {
  title: string;
  link: string;
  publishedAt: string | null;
  description: string;
  sourceName: string;
};

function firstTag(xml: string, tag: string): string {
  const m = xml.match(new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, "i"));
  if (!m) return "";
  return m[1]
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/\s+/g, " ")
    .trim();
}

export function parseRss(xml: string, sourceName: string, limit = 15): FeedItem[] {
  const items: FeedItem[] = [];
  const blocks = xml.match(/<item[\s>][\s\S]*?<\/item>/gi) ?? [];
  for (const block of blocks.slice(0, limit)) {
    const title = firstTag(block, "title");
    // <link> in RSS is plain text; some feeds wrap it in CDATA.
    const rawLink = block.match(/<link[^>]*>([\s\S]*?)<\/link>/i)?.[1] ?? "";
    const link = rawLink.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").trim();
    const pubDate = firstTag(block, "pubDate") || firstTag(block, "dc:date");
    const description = firstTag(block, "description").slice(0, 500);
    if (!title || !link.startsWith("http")) continue;
    let publishedAt: string | null = null;
    const d = new Date(pubDate);
    if (pubDate && !Number.isNaN(d.getTime())) publishedAt = d.toISOString();
    items.push({ title, link, publishedAt, description, sourceName });
  }
  return items;
}

/**
 * fetch() drops cookies between redirects, which breaks sites (e.g. Youm7)
 * that do a set-cookie-then-redirect bot check. Follow redirects manually,
 * carrying cookies along the hop chain.
 */
async function fetchWithCookies(url: string): Promise<Response | null> {
  const cookies = new Map<string, string>();
  let current = url;
  for (let hop = 0; hop < 6; hop++) {
    const res = await fetch(current, {
      redirect: "manual",
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        Accept: "application/rss+xml, application/xml, text/xml, */*",
        ...(cookies.size > 0 && {
          Cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
        }),
      },
      signal: AbortSignal.timeout(15_000),
    });

    for (const value of res.headers.getSetCookie?.() ?? []) {
      const [pair] = value.split(";");
      const eq = pair.indexOf("=");
      if (eq > 0) cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
    }

    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) return null;
      current = new URL(location, current).toString();
      continue;
    }
    return res;
  }
  return null;
}

export async function fetchFeed(source: NewsSource): Promise<FeedItem[]> {
  try {
    const res = await fetchWithCookies(source.feedUrl);
    if (!res?.ok) return [];
    return parseRss(await res.text(), source.name);
  } catch {
    // Dead or slow feed — skip it this run.
    return [];
  }
}

/** Cheap first-pass ticker tagging by symbol/company-name keyword match. */
export function tagTickers(
  text: string,
  tickers: { symbol: string; company_name: string }[]
): string[] {
  const lower = text.toLowerCase();
  const found = new Set<string>();
  for (const t of tickers) {
    if (
      new RegExp(`\\b${t.symbol}\\b`, "i").test(text) ||
      lower.includes(t.company_name.toLowerCase())
    ) {
      found.add(t.symbol);
    }
  }
  return [...found];
}
