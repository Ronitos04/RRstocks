import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchFunds, fetchStocks, FUND_SECTOR } from "@/lib/market";

export const maxDuration = 300;

/**
 * Scheduled market job. There is no free official EGX API, so this pulls the
 * whole board (~400 stocks) plus the mutual-funds directory (~220 NAVs) from
 * Mubasher's public data and stores timestamped snapshots — the UI always
 * says "as of", never "live".
 *
 * It also keeps the tickers table in sync: any instrument Mubasher lists
 * that we don't know yet is inserted automatically (insert-only, so curated
 * seed names, sectors and EGX30 flags are never overwritten).
 */
export async function GET(request: Request) {
  const auth = request.headers.get("authorization");
  if (auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createAdminClient();

  const [stocks, funds] = await Promise.all([fetchStocks(), fetchFunds()]);
  if (stocks.length === 0) {
    return NextResponse.json(
      { error: "Stock source returned nothing — check the Mubasher endpoints in src/lib/market.ts" },
      { status: 502 }
    );
  }

  // Sync the instrument list (new symbols only).
  const tickerRows = [
    ...stocks.map((s) => ({
      symbol: s.symbol,
      company_name: s.nameEn,
      company_name_ar: s.nameAr || null,
      active: true,
    })),
    ...funds.map((f) => ({
      symbol: f.symbol,
      company_name: f.nameEn,
      company_name_ar: f.nameAr || null,
      sector: FUND_SECTOR,
      active: true,
    })),
  ];
  const { error: syncError } = await supabase
    .from("tickers")
    .upsert(tickerRows, { onConflict: "symbol", ignoreDuplicates: true });
  if (syncError) {
    console.error("cron/prices: ticker sync failed", syncError);
    return NextResponse.json({ error: syncError.message }, { status: 500 });
  }

  const asOf = new Date().toISOString();
  const snapshots = [
    ...stocks.flatMap((s) =>
      s.price !== null ? [{ ticker: s.symbol, price: s.price, as_of: asOf }] : []
    ),
    ...funds.flatMap((f) =>
      f.nav !== null ? [{ ticker: f.symbol, price: f.nav, as_of: asOf }] : []
    ),
  ];

  const { error: insertError } = await supabase
    .from("price_snapshots")
    .insert(snapshots);
  if (insertError) {
    console.error("cron/prices: insert failed", insertError);
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  // Trim history so the free-tier database doesn't grow unbounded.
  await supabase.rpc("prune_price_snapshots");

  return NextResponse.json({
    stocks: stocks.length,
    funds: funds.length,
    snapshotsStored: snapshots.length,
    asOf,
  });
}
