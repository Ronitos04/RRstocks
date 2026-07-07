import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createGroq, extractJson, VISION_MODEL, withRetry } from "@/lib/groq";
import {
  TIMEFRAMES,
  TIMEFRAME_LABELS,
  type RiskLabel,
  type Timeframe,
  type Verdict,
} from "@/lib/types";

export const maxDuration = 60;

const VERDICTS: Verdict[] = ["buy", "hold", "avoid", "sell"];
const RISKS: RiskLabel[] = ["low", "medium", "high"];

const SYSTEM_PROMPT = `You are an experienced technical analyst reading chart screenshots of a stock listed on the Egyptian Exchange (EGX). Prices are in EGP.

You will receive 1-5 chart images, each labeled with its timeframe. Analyze trend direction, momentum, key support/resistance levels, volume patterns if visible, and cross-timeframe alignment or conflict.

Respond with ONLY a JSON object, no other text, in exactly this shape:
{
  "verdict": "buy" | "hold" | "avoid" | "sell",
  "risk_label": "low" | "medium" | "high",
  "risk_reason": "one sentence explaining the risk label",
  "per_timeframe": { "<timeframe key>": "1-2 sentence read of that chart" },
  "support": "nearest meaningful support level, as a price or short phrase",
  "resistance": "nearest meaningful resistance level, as a price or short phrase",
  "buy_zone": "the price range where accumulating offers a favorable risk/reward, e.g. '118-124 EGP', derived from visible support/structure",
  "entry_signal": "the specific condition worth WAITING for before buying — e.g. 'a pullback to the buy zone that holds for 2-3 sessions' or 'a daily close above X on rising volume'. If the chart says don't buy at all, say that plainly",
  "targets": ["nearest realistic upside target", "next target if the first breaks (optional)"],
  "stop_loss": "the price where a buyer following this plan should exit, just below meaningful structure",
  "invalidation": "what would prove this read wrong, e.g. 'a daily close below X'",
  "summary": "one plain-English paragraph synthesizing all timeframes"
}

Rules:
- per_timeframe keys must be exactly the timeframe keys you were given (e.g. "day", "week", "month", "6m", "year") and only those.
- Anchor buy_zone, targets and stop_loss to actual price levels readable on the charts (axis labels, visible swing highs/lows) — never invent precise numbers the images don't support; use approximate ranges when the axis is coarse.
- Keep the plan internally consistent: stop_loss below buy_zone, targets above it, and risk_reason should reflect the distance between them.
- If fewer than 5 timeframes were provided, say in the summary that the read is less complete.
- Be honest about uncertainty. Never promise outcomes. If an image is not a readable stock chart, say so in that timeframe's note and lower your confidence.
- If the instrument is a mutual fund NAV curve rather than a candlestick stock chart, adapt: trend and drawdown matter, intraday levels don't — say so.`;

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

  const ticker = String(form.get("ticker") ?? "").toUpperCase().trim();
  if (!ticker) {
    return NextResponse.json({ error: "Missing ticker" }, { status: 400 });
  }

  const images: { tf: Timeframe; file: File }[] = [];
  for (const tf of TIMEFRAMES) {
    const file = form.get(tf);
    if (file instanceof File && file.size > 0) {
      if (!file.type.startsWith("image/")) {
        return NextResponse.json(
          { error: `${TIMEFRAME_LABELS[tf]} upload is not an image` },
          { status: 400 }
        );
      }
      if (file.size > 4 * 1024 * 1024) {
        return NextResponse.json(
          { error: `${TIMEFRAME_LABELS[tf]} image is over 4 MB` },
          { status: 400 }
        );
      }
      images.push({ tf, file });
    }
  }
  if (images.length === 0) {
    return NextResponse.json(
      { error: "Upload at least one chart image" },
      { status: 400 }
    );
  }

  // Store originals so past analyses keep their evidence.
  const analysisKey = crypto.randomUUID();
  const imageRefs: Partial<Record<Timeframe, string>> = {};
  const dataUrls: { tf: Timeframe; url: string }[] = [];

  for (const { tf, file } of images) {
    const bytes = Buffer.from(await file.arrayBuffer());
    const ext = file.type === "image/png" ? "png" : "jpg";
    const path = `${user.id}/charts/${analysisKey}/${tf}.${ext}`;

    const { error: uploadError } = await supabase.storage
      .from("uploads")
      .upload(path, bytes, { contentType: file.type });
    if (uploadError) {
      return NextResponse.json(
        { error: `Could not store the ${TIMEFRAME_LABELS[tf]} image: ${uploadError.message}` },
        { status: 500 }
      );
    }
    imageRefs[tf] = path;
    dataUrls.push({ tf, url: `data:${file.type};base64,${bytes.toString("base64")}` });
  }

  // One Groq vision call carries all timeframes (the 5-image cap matches exactly).
  let parsed: Record<string, unknown>;
  try {
    const groq = createGroq();
    const completion = await withRetry(() =>
      groq.chat.completions.create({
        model: VISION_MODEL,
        temperature: 0.3,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `${SYSTEM_PROMPT}\n\nTicker: ${ticker} (EGX). Timeframes provided, in order: ${dataUrls
                  .map((d) => `"${d.tf}" (${TIMEFRAME_LABELS[d.tf]})`)
                  .join(", ")}.`,
              },
              ...dataUrls.map((d) => ({
                type: "image_url" as const,
                image_url: { url: d.url },
              })),
            ],
          },
        ],
      })
    );
    const text = completion.choices[0]?.message?.content ?? "";
    parsed = extractJson(text) as Record<string, unknown>;
  } catch (err) {
    console.error("analyze: Groq call failed", err);
    return NextResponse.json(
      { error: "The analysis model is unavailable or rate-limited right now. Try again in a minute." },
      { status: 502 }
    );
  }

  const verdict = VERDICTS.includes(parsed.verdict as Verdict)
    ? (parsed.verdict as Verdict)
    : "hold";
  const risk = RISKS.includes(parsed.risk_label as RiskLabel)
    ? (parsed.risk_label as RiskLabel)
    : "medium";

  const perTf: Partial<Record<Timeframe, string>> = {};
  const rawPerTf = (parsed.per_timeframe ?? {}) as Record<string, unknown>;
  for (const { tf } of images) {
    if (typeof rawPerTf[tf] === "string") perTf[tf] = rawPerTf[tf] as string;
  }

  const { data: row, error: insertError } = await supabase
    .from("chart_analyses")
    .insert({
      user_id: user.id,
      ticker,
      image_refs: imageRefs,
      verdict,
      risk_label: risk,
      risk_reason: String(parsed.risk_reason ?? ""),
      per_timeframe_notes: perTf,
      key_levels: {
        support: String(parsed.support ?? "—"),
        resistance: String(parsed.resistance ?? "—"),
        buy_zone: String(parsed.buy_zone ?? ""),
        entry_signal: String(parsed.entry_signal ?? ""),
        targets: Array.isArray(parsed.targets)
          ? parsed.targets.slice(0, 3).map(String)
          : [],
        stop_loss: String(parsed.stop_loss ?? ""),
      },
      invalidation_note: String(parsed.invalidation ?? ""),
      summary_text: String(parsed.summary ?? ""),
    })
    .select("id")
    .single();

  if (insertError || !row) {
    console.error("analyze: insert failed", insertError);
    return NextResponse.json(
      { error: "Analysis succeeded but saving it failed. Try again." },
      { status: 500 }
    );
  }

  return NextResponse.json({ id: row.id });
}
