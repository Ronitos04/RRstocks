import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createGroq, extractJson, VISION_MODEL, withRetry } from "@/lib/groq";
import { FUND_SECTOR } from "@/lib/market";
import type { ParsedHolding } from "@/lib/types";

export const maxDuration = 60;

const PROMPT = `This is a screenshot of a retail investor's portfolio in a trading app (usually Thndr, Egypt). It can contain TWO kinds of positions, often in separate sections:
1. Stocks (EGX equities) — usually shown with a ticker or company name, number of shares, and average cost per share in EGP.
2. Mutual funds (صناديق الاستثمار) — usually shown by fund name (often Arabic, e.g. "أهلي تمويل", "AZ-Opportunity"), number of units/certificates, and average cost or NAV per unit.

Extract EVERY position of both kinds. Respond with ONLY a JSON object:
{
  "holdings": [
    {
      "seen_as": "the ticker, company name, or fund name EXACTLY as printed in the screenshot",
      "type": "stock" | "fund",
      "shares": <number of shares or fund units>,
      "avg_cost": <average cost per share/unit in EGP, 0 if not visible>
    }
  ]
}

Rules:
- Copy seen_as faithfully (keep Arabic as Arabic) — matching to instruments happens later.
- Never invent positions. If nothing readable, return {"holdings": []}.`;

/** Latin lowercased, Arabic letter-forms normalized, noise words dropped. */
function normalize(s: string): string {
  return s
    .toLowerCase()
    .replace(/[أإآ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/[ً-ْ]/g, "") // diacritics
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\b(صندوق|شركه|البنك|بنك|fund|the|for|of|and|co|company|egypt|egyptian)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

type Instrument = {
  symbol: string;
  company_name: string;
  company_name_ar: string | null;
  sector: string | null;
};

function bestMatch(
  seenAs: string,
  instruments: Instrument[],
  wantFund: boolean
): Instrument | null {
  const raw = seenAs.trim().toUpperCase();
  const pool = instruments.filter(
    (i) => (i.sector === FUND_SECTOR) === wantFund
  );

  // Exact symbol hit first (stocks are often printed as tickers).
  const bySymbol = pool.find((i) => i.symbol === raw);
  if (bySymbol) return bySymbol;

  const query = normalize(seenAs);
  const queryTokens = query.split(" ").filter((t) => t.length > 1);
  if (queryTokens.length === 0) return null;

  let best: Instrument | null = null;
  let bestScore = 0;
  for (const inst of pool) {
    for (const name of [inst.company_name, inst.company_name_ar ?? ""]) {
      if (!name) continue;
      const cand = normalize(name);
      if (!cand) continue;
      if (cand === query) return inst;
      const candTokens = new Set(cand.split(" "));
      const hits = queryTokens.filter((t) => candTokens.has(t)).length;
      const score = hits / Math.max(queryTokens.length, candTokens.size);
      if (score > bestScore) {
        bestScore = score;
        best = inst;
      }
    }
  }
  return bestScore >= 0.4 ? best : null;
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid upload" }, { status: 400 });
  }

  const file = form.get("screenshot");
  if (!(file instanceof File) || !file.type.startsWith("image/")) {
    return NextResponse.json(
      { error: "Upload an image of your portfolio screen" },
      { status: 400 }
    );
  }
  if (file.size > 4 * 1024 * 1024) {
    return NextResponse.json(
      { error: "Screenshot is over 4 MB — crop it and try again" },
      { status: 400 }
    );
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  const dataUrl = `data:${file.type};base64,${bytes.toString("base64")}`;

  let raw: { seen_as: string; type: string; shares: number; avg_cost: number }[];
  try {
    const groq = createGroq();
    const completion = await withRetry(() =>
      groq.chat.completions.create({
        model: VISION_MODEL,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "user",
            content: [
              { type: "text", text: PROMPT },
              { type: "image_url", image_url: { url: dataUrl } },
            ],
          },
        ],
      })
    );
    const parsed = extractJson(
      completion.choices[0]?.message?.content ?? ""
    ) as { holdings?: unknown };
    raw = Array.isArray(parsed.holdings)
      ? parsed.holdings
          .filter(
            (h): h is Record<string, unknown> =>
              typeof h === "object" && h !== null
          )
          .map((h) => ({
            seen_as: String(h.seen_as ?? h.ticker ?? "").trim(),
            type: h.type === "fund" ? "fund" : "stock",
            shares: Number(h.shares) || 0,
            avg_cost: Number(h.avg_cost) || 0,
          }))
          .filter((h) => h.seen_as)
      : [];
  } catch (err) {
    console.error("portfolio/parse: Groq call failed", err);
    return NextResponse.json(
      { error: "The reading model is unavailable or rate-limited right now. Try again in a minute." },
      { status: 502 }
    );
  }

  // Match what the screenshot showed against the instrument list (stocks +
  // funds), so Arabic fund names resolve to their FUND-xxxx symbols.
  const { data: instruments } = await supabase
    .from("tickers")
    .select("symbol, company_name, company_name_ar, sector")
    .eq("active", true);

  const holdings: ParsedHolding[] = raw.map((h) => {
    const match = bestMatch(h.seen_as, instruments ?? [], h.type === "fund");
    return {
      ticker: match?.symbol ?? h.seen_as.toUpperCase(),
      shares: h.shares,
      avg_cost: h.avg_cost,
      seen_as: h.seen_as,
      matched_name: match?.company_name,
    };
  });

  return NextResponse.json({ holdings });
}
