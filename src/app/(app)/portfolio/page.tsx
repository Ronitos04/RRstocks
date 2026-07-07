import { PageTitle } from "@/components/ui";
import { createClient } from "@/lib/supabase/server";
import type {
  Holding,
  PortfolioGuidance,
  PriceSnapshot,
  Ticker,
} from "@/lib/types";
import { PortfolioClient } from "./portfolio-client";

export const metadata = { title: "Portfolio" };

export default async function PortfolioPage() {
  const supabase = await createClient();

  const [{ data: holdings }, { data: tickers }, { data: guidance }] =
    await Promise.all([
      supabase
        .from("portfolio_holdings")
        .select("*")
        .order("created_at"),
      supabase.from("tickers").select("*").eq("active", true).order("symbol"),
      supabase.from("portfolio_guidance").select("*"),
    ]);

  const held = (holdings ?? []) as Holding[];
  const symbols = held.map((h) => h.ticker);

  let prices: PriceSnapshot[] = [];
  if (symbols.length > 0) {
    const { data } = await supabase
      .from("latest_prices")
      .select("*")
      .in("ticker", symbols);
    prices = (data ?? []) as PriceSnapshot[];
  }

  return (
    <div>
      <PageTitle
        title="Portfolio"
        lede="Your EGX holdings against the latest scraped prices, with directional guidance per position. Prices are delayed, never live."
      />
      <PortfolioClient
        holdings={held}
        tickers={(tickers ?? []) as Ticker[]}
        prices={prices}
        guidance={(guidance ?? []) as PortfolioGuidance[]}
      />
    </div>
  );
}
