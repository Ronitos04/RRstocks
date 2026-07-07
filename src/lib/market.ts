/**
 * Mubasher public market data for Egypt: the full EGX stock board and the
 * mutual funds directory (NAVs). Two hosts serve the same data localized —
 * english.mubasher.info and www.mubasher.info (Arabic) — merged by code so
 * every instrument carries both names.
 *
 * Funds get synthetic symbols ("FUND-<id>") and sector 'Mutual Fund' in the
 * tickers table; that sector value is how the rest of the app tells funds
 * and stocks apart without a schema change.
 */

export const FUND_SECTOR = "Mutual Fund";

export function isFundSymbol(symbol: string): boolean {
  return symbol.startsWith("FUND-");
}

export type StockQuote = {
  symbol: string;
  nameEn: string;
  nameAr: string;
  price: number | null;
};

export type FundQuote = {
  symbol: string; // FUND-<id>
  nameEn: string;
  nameAr: string;
  nav: number | null;
};

function num(v: unknown): number | null {
  const n = typeof v === "string" ? parseFloat(v.replace(/,/g, "")) : Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
}

async function fetchJson(url: string): Promise<unknown | null> {
  try {
    const res = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; RRstocks/1.0)",
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(25_000),
    });
    if (!res.ok) return null;
    return await res.json();
  } catch {
    return null;
  }
}

type RawStock = { code?: unknown; name?: unknown; value?: unknown };

function stockRows(payload: unknown): { code: string; name: string; price: number | null }[] {
  const list = (payload as { prices?: RawStock[] })?.prices;
  if (!Array.isArray(list)) return [];
  return list.flatMap((r) => {
    const code = String(r.code ?? "").toUpperCase().trim();
    if (!code) return [];
    return [{ code, name: String(r.name ?? "").trim(), price: num(r.value) }];
  });
}

/** Full EGX board (~400 names), English + Arabic merged by code. */
export async function fetchStocks(): Promise<StockQuote[]> {
  const [en, ar] = await Promise.all([
    fetchJson("https://english.mubasher.info/api/1/stocks/prices/all?country=eg"),
    fetchJson("https://www.mubasher.info/api/1/stocks/prices/all?country=eg"),
  ]);
  const enRows = stockRows(en);
  const arByCode = new Map(stockRows(ar).map((r) => [r.code, r]));
  // English feed drives; Arabic names joined where available.
  return enRows.map((r) => ({
    symbol: r.code,
    nameEn: r.name || r.code,
    nameAr: arByCode.get(r.code)?.name ?? "",
    price: r.price ?? arByCode.get(r.code)?.price ?? null,
  }));
}

type RawFund = { fundId?: unknown; name?: unknown; price?: unknown };

async function fetchFundPages(host: string): Promise<Map<number, { name: string; nav: number | null }>> {
  const out = new Map<number, { name: string; nav: number | null }>();
  // Offset pagination (start=0,20,...); hard cap keeps a hung API from looping.
  for (let start = 0; start < 600; start += 20) {
    const payload = await fetchJson(`https://${host}/api/1/funds?country=eg&start=${start}`);
    const rows = (payload as { rows?: RawFund[] })?.rows;
    if (!Array.isArray(rows) || rows.length === 0) break;
    for (const r of rows) {
      const id = Number(r.fundId);
      if (!Number.isFinite(id) || out.has(id)) continue;
      out.set(id, { name: String(r.name ?? "").trim(), nav: num(r.price) });
    }
    if (rows.length < 20) break;
  }
  return out;
}

/** Egyptian mutual funds directory with latest NAVs, both languages. */
export async function fetchFunds(): Promise<FundQuote[]> {
  const [en, ar] = await Promise.all([
    fetchFundPages("english.mubasher.info"),
    fetchFundPages("www.mubasher.info"),
  ]);
  const funds: FundQuote[] = [];
  for (const [id, e] of en) {
    funds.push({
      symbol: `FUND-${id}`,
      nameEn: e.name || `Fund ${id}`,
      nameAr: ar.get(id)?.name ?? "",
      nav: e.nav ?? ar.get(id)?.nav ?? null,
    });
  }
  return funds;
}
