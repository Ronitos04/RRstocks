import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createGroq, extractJson, TEXT_MODEL, withRetry } from "@/lib/groq";
import type { GuidanceLabel } from "@/lib/types";

export const maxDuration = 60;

const LABELS: GuidanceLabel[] = [
  "hold",
  "consider_trimming",
  "consider_adding",
  "consider_selling",
];

export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const { data: holdings } = await supabase
    .from("portfolio_holdings")
    .select("ticker, shares, avg_cost");

  if (!holdings?.length) {
    return NextResponse.json({ error: "No positions to review" }, { status: 400 });
  }

  const symbols = holdings.map((h) => h.ticker);

  // Assemble everything the model may weigh: latest price, the user's most
  // recent chart verdict, and recent headlines per ticker.
  const [{ data: prices }, { data: analyses }, { data: news }] =
    await Promise.all([
      supabase.from("latest_prices").select("*").in("ticker", symbols),
      supabase
        .from("chart_analyses")
        .select("ticker, verdict, summary_text, created_at")
        .in("ticker", symbols)
        .order("created_at", { ascending: false })
        .limit(20),
      supabase
        .from("news_articles")
        .select("tickers, headline")
        .overlaps("tickers", symbols)
        .order("published_at", { ascending: false })
        .limit(15),
    ]);

  const priceMap = new Map((prices ?? []).map((p) => [p.ticker, p]));
  const latestAnalysis = new Map<string, { verdict: string; summary_text: string }>();
  for (const a of analyses ?? []) {
    if (!latestAnalysis.has(a.ticker)) latestAnalysis.set(a.ticker, a);
  }

  const positions = holdings.map((h) => {
    const price = priceMap.get(h.ticker)?.price ?? null;
    const plPct =
      price && h.avg_cost > 0
        ? (((price - h.avg_cost) / h.avg_cost) * 100).toFixed(1)
        : null;
    const chart = latestAnalysis.get(h.ticker);
    const headlines = (news ?? [])
      .filter((n) => n.tickers?.includes(h.ticker))
      .slice(0, 3)
      .map((n) => n.headline);
    return {
      ticker: h.ticker,
      shares: h.shares,
      avg_cost: h.avg_cost,
      last_price: price,
      unrealized_pl_pct: plPct,
      latest_chart_read: chart
        ? `${chart.verdict.toUpperCase()}: ${chart.summary_text}`.slice(0, 300)
        : null,
      recent_headlines: headlines,
    };
  });

  const prompt = `You are reviewing a retail investor's Egyptian Exchange (EGX) portfolio. For each position you have: shares, average cost (EGP), last scraped price (may be null or stale), unrealized P/L %, the user's most recent AI chart read if any, and recent headlines if any.

Positions:
${JSON.stringify(positions, null, 2)}

For EACH position, give directional guidance. Respond with ONLY a JSON object:
{
  "guidance": [
    { "ticker": "...", "label": "hold" | "consider_trimming" | "consider_adding" | "consider_selling", "rationale": "one short sentence" }
  ]
}

Rules:
- One entry per position, same tickers as given.
- This is directional guidance, never an instruction — the rationale must not read as a command or a certainty.
- If data is missing (no price, no chart read), be conservative: prefer "hold" and say why in the rationale.`;

  try {
    const groq = createGroq();
    const completion = await withRetry(() =>
      groq.chat.completions.create({
        model: TEXT_MODEL,
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: prompt }],
      })
    );
    const parsed = extractJson(
      completion.choices[0]?.message?.content ?? ""
    ) as { guidance?: unknown };

    const items = Array.isArray(parsed.guidance) ? parsed.guidance : [];
    const rows = items
      .filter(
        (g): g is { ticker: string; label: string; rationale: string } =>
          typeof g === "object" &&
          g !== null &&
          symbols.includes(String((g as Record<string, unknown>).ticker))
      )
      .map((g) => ({
        user_id: user.id,
        ticker: String(g.ticker).toUpperCase(),
        guidance_label: LABELS.includes(g.label as GuidanceLabel)
          ? (g.label as GuidanceLabel)
          : "hold",
        rationale: String(g.rationale ?? "").slice(0, 400),
        generated_at: new Date().toISOString(),
      }));

    if (rows.length === 0) {
      return NextResponse.json(
        { error: "The model returned nothing usable. Try again." },
        { status: 502 }
      );
    }

    const { error } = await supabase
      .from("portfolio_guidance")
      .upsert(rows, { onConflict: "user_id,ticker" });
    if (error) {
      console.error("portfolio/guidance: upsert failed", error);
      return NextResponse.json({ error: "Saving guidance failed" }, { status: 500 });
    }

    return NextResponse.json({ count: rows.length });
  } catch (err) {
    console.error("portfolio/guidance: Groq call failed", err);
    return NextResponse.json(
      { error: "The guidance model is unavailable or rate-limited right now. Try again in a minute." },
      { status: 502 }
    );
  }
}
