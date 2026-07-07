"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import { InlineDisclaimer } from "@/components/disclaimer";
import { TickerSelect } from "@/components/ticker-select";
import {
  Button,
  Card,
  EmptyState,
  ErrorNote,
  Eyebrow,
  Field,
  inputClass,
} from "@/components/ui";
import { ChangeCell, GuidanceChip } from "@/components/verdict";
import { fmtDateTime, fmtMoney, fmtNum, fmtPct } from "@/lib/format";
import { createClient } from "@/lib/supabase/client";
import type {
  Holding,
  ParsedHolding,
  PortfolioGuidance,
  PriceSnapshot,
  Ticker,
} from "@/lib/types";

type Props = {
  holdings: Holding[];
  tickers: Ticker[];
  prices: PriceSnapshot[];
  guidance: PortfolioGuidance[];
};

export function PortfolioClient({ holdings, tickers, prices, guidance }: Props) {
  const router = useRouter();
  const supabase = useMemo(() => createClient(), []);

  const [mode, setMode] = useState<"none" | "manual" | "screenshot">("none");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  // Manual entry state
  const [ticker, setTicker] = useState("");
  const [shares, setShares] = useState("");
  const [avgCost, setAvgCost] = useState("");
  const [date, setDate] = useState("");
  const [editingId, setEditingId] = useState<string | null>(null);

  // Screenshot flow state
  const fileInput = useRef<HTMLInputElement>(null);
  const [parsed, setParsed] = useState<ParsedHolding[] | null>(null);
  const [parsing, setParsing] = useState(false);

  const priceMap = new Map(prices.map((p) => [p.ticker, p]));
  const guidanceMap = new Map(guidance.map((g) => [g.ticker, g]));
  const nameMap = new Map(tickers.map((t) => [t.symbol, t]));

  const rows = holdings.map((h) => {
    const snap = priceMap.get(h.ticker);
    const value = snap ? h.shares * snap.price : null;
    const cost = h.shares * h.avg_cost;
    return {
      holding: h,
      snap,
      value,
      cost,
      pl: value !== null ? value - cost : null,
      plPct: value !== null && cost > 0 ? ((value - cost) / cost) * 100 : null,
    };
  });

  const totalValue = rows.reduce((s, r) => s + (r.value ?? r.cost), 0);
  const totalCost = rows.reduce((s, r) => s + r.cost, 0);
  const totalPl = totalValue - totalCost;
  const priced = rows.filter((r) => r.value !== null).length;

  const oldestPrice = prices.length
    ? prices.reduce((a, b) => (a.as_of < b.as_of ? a : b)).as_of
    : null;

  // Deterministic concentration note — no AI needed for arithmetic.
  const biggest = rows.reduce(
    (max, r) =>
      (r.value ?? r.cost) > (max?.value ?? max?.cost ?? 0) ? r : max,
    rows[0]
  );
  const concentration =
    biggest && totalValue > 0
      ? ((biggest.value ?? biggest.cost) / totalValue) * 100
      : 0;

  function resetForm() {
    setTicker("");
    setShares("");
    setAvgCost("");
    setDate("");
    setEditingId(null);
    setMode("none");
    setError("");
  }

  async function saveManual(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const payload = {
      ticker,
      shares: Number(shares),
      avg_cost: Number(avgCost),
      purchase_date: date || null,
      source: "manual" as const,
    };
    const { error } = editingId
      ? await supabase
          .from("portfolio_holdings")
          .update({ ...payload, updated_at: new Date().toISOString() })
          .eq("id", editingId)
      : await supabase.from("portfolio_holdings").insert(payload);
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    resetForm();
    router.refresh();
  }

  function startEdit(h: Holding) {
    setMode("manual");
    setEditingId(h.id);
    setTicker(h.ticker);
    setShares(String(h.shares));
    setAvgCost(String(h.avg_cost));
    setDate(h.purchase_date ?? "");
  }

  async function remove(id: string) {
    if (!confirm("Remove this position?")) return;
    await supabase.from("portfolio_holdings").delete().eq("id", id);
    router.refresh();
  }

  async function parseScreenshot(file: File) {
    setParsing(true);
    setError("");
    const form = new FormData();
    form.set("screenshot", file);
    const res = await fetch("/api/portfolio/parse", {
      method: "POST",
      body: form,
    });
    setParsing(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "Could not read that screenshot. Try a clearer one or enter positions manually.");
      return;
    }
    const { holdings: found } = await res.json();
    if (!found?.length) {
      setError("No positions were found in that screenshot. Try a clearer one or enter them manually.");
      return;
    }
    setParsed(found);
  }

  async function confirmParsed() {
    if (!parsed) return;
    setBusy(true);
    const valid = parsed.filter(
      (p) => p.ticker && p.shares > 0 && p.avg_cost > 0
    );
    const { error } = await supabase.from("portfolio_holdings").insert(
      valid.map((p) => ({
        ticker: p.ticker.toUpperCase(),
        shares: p.shares,
        avg_cost: p.avg_cost,
        source: "screenshot" as const,
      }))
    );
    setBusy(false);
    if (error) {
      setError(error.message);
      return;
    }
    setParsed(null);
    setMode("none");
    router.refresh();
  }

  async function refreshGuidance() {
    setBusy(true);
    setError("");
    const res = await fetch("/api/portfolio/guidance", { method: "POST" });
    setBusy(false);
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "Guidance is unavailable right now. Try again in a minute.");
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-12">
      {/* Summary strip */}
      {holdings.length > 0 && (
        <section>
          <div className="grid gap-px overflow-hidden rounded-xl border border-hairline bg-hairline sm:grid-cols-3">
            <div className="bg-paper p-5">
              <Eyebrow>Total value</Eyebrow>
              <p className="data mt-2 text-2xl font-semibold">
                {fmtMoney(totalValue)}
              </p>
            </div>
            <div className="bg-paper p-5">
              <Eyebrow>Unrealized P/L</Eyebrow>
              <p
                className={`data mt-2 text-2xl font-semibold ${
                  totalPl > 0 ? "text-up" : totalPl < 0 ? "text-down" : ""
                }`}
              >
                {totalPl >= 0 ? "+" : ""}
                {fmtMoney(totalPl)}
                {totalCost > 0 && (
                  <span className="ml-2 text-sm font-normal">
                    {fmtPct((totalPl / totalCost) * 100)}
                  </span>
                )}
              </p>
            </div>
            <div className="bg-paper p-5">
              <Eyebrow>Health</Eyebrow>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                {concentration > 40 && biggest
                  ? `${biggest.holding.ticker} is ${concentration.toFixed(0)}% of the portfolio — concentrated.`
                  : "No single position dominates."}
                {priced < rows.length &&
                  ` ${rows.length - priced} position${rows.length - priced > 1 ? "s" : ""} valued at cost — no scraped price yet.`}
              </p>
            </div>
          </div>
          {oldestPrice && (
            <p className="data mt-2 text-xs text-muted">
              Prices as of {fmtDateTime(oldestPrice)}
            </p>
          )}
        </section>
      )}

      {/* Holdings table */}
      <section>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <Eyebrow>Positions</Eyebrow>
          <div className="flex gap-2">
            {holdings.length > 0 && (
              <Button variant="secondary" onClick={refreshGuidance} disabled={busy}>
                {busy ? "Working…" : "Refresh guidance"}
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                setMode("screenshot");
                setParsed(null);
                setError("");
              }}
            >
              Upload Thndr screenshot
            </Button>
            <Button onClick={() => (mode === "manual" ? resetForm() : setMode("manual"))}>
              {mode === "manual" ? "Cancel" : "Add position"}
            </Button>
          </div>
        </div>

        {holdings.length === 0 && mode === "none" && (
          <EmptyState title="No positions yet">
            Add your EGX holdings manually, or upload a screenshot of your
            Thndr portfolio and we&apos;ll read it for you.
          </EmptyState>
        )}

        {holdings.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-collapse text-sm">
              <thead>
                <tr className="border-b border-ink text-left">
                  {["Stock", "Shares", "Avg cost", "Last price", "Value", "P/L", "Guidance", ""].map(
                    (h, i) => (
                      <th
                        key={h + i}
                        className={`py-2.5 pr-4 text-[11px] font-medium uppercase tracking-[0.14em] text-muted ${
                          i >= 1 && i <= 5 ? "text-right" : ""
                        }`}
                      >
                        {h}
                      </th>
                    )
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map(({ holding: h, snap, value, pl, plPct }) => {
                  const g = guidanceMap.get(h.ticker);
                  const t = nameMap.get(h.ticker);
                  return (
                    <tr key={h.id} className="border-b border-hairline align-top">
                      <td className="py-3.5 pr-4">
                        {h.ticker.startsWith("FUND-") ? (
                          <>
                            <span className="font-medium">
                              {t?.company_name ?? h.ticker}
                            </span>
                            <span className="mt-0.5 block text-xs text-muted">
                              Mutual fund
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="data font-semibold">{h.ticker}</span>
                            {t && (
                              <span className="mt-0.5 block text-xs text-muted">
                                {t.company_name}
                              </span>
                            )}
                          </>
                        )}
                      </td>
                      <td className="data py-3.5 pr-4 text-right">
                        {fmtNum(h.shares, 0)}
                      </td>
                      <td className="data py-3.5 pr-4 text-right">
                        {fmtNum(h.avg_cost)}
                      </td>
                      <td className="data py-3.5 pr-4 text-right">
                        {snap ? fmtNum(snap.price) : "—"}
                      </td>
                      <td className="data py-3.5 pr-4 text-right">
                        {value !== null ? fmtNum(value) : "—"}
                      </td>
                      <td className="py-3.5 pr-4 text-right">
                        {pl !== null && plPct !== null ? (
                          <>
                            <ChangeCell value={plPct} />
                            <span
                              className={`data mt-0.5 block text-xs ${
                                pl > 0 ? "text-up" : pl < 0 ? "text-down" : "text-muted"
                              }`}
                            >
                              {pl >= 0 ? "+" : ""}
                              {fmtNum(pl)}
                            </span>
                          </>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="py-3.5 pr-4">
                        {g ? (
                          <>
                            <GuidanceChip label={g.guidance_label} />
                            <span className="mt-1 block max-w-[220px] text-xs leading-relaxed text-muted">
                              {g.rationale}
                            </span>
                          </>
                        ) : (
                          <span className="text-xs text-muted">
                            Run &ldquo;Refresh guidance&rdquo;
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 text-right">
                        <div className="flex justify-end gap-3 text-xs">
                          <Link
                            href="/analyzer"
                            className="text-muted hover:text-ink"
                            title="Run a chart analysis"
                          >
                            Charts
                          </Link>
                          <Link
                            href={`/news?ticker=${h.ticker}`}
                            className="text-muted hover:text-ink"
                          >
                            News
                          </Link>
                          <button
                            onClick={() => startEdit(h)}
                            className="text-muted hover:text-ink"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => remove(h.id)}
                            className="text-muted hover:text-down"
                          >
                            Delete
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <ErrorNote>{error}</ErrorNote>
      </section>

      {/* Manual entry */}
      {mode === "manual" && (
        <Card className="max-w-lg p-6">
          <h2 className="font-display text-lg font-semibold">
            {editingId ? "Edit position" : "Add position"}
          </h2>
          <form onSubmit={saveManual} className="mt-5 space-y-4">
            <Field label="Stock">
              <TickerSelect tickers={tickers} value={ticker} onChange={setTicker} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Shares" htmlFor="shares">
                <input
                  id="shares"
                  type="number"
                  min="1"
                  step="1"
                  required
                  className={inputClass}
                  value={shares}
                  onChange={(e) => setShares(e.target.value)}
                />
              </Field>
              <Field label="Avg cost / share (EGP)" htmlFor="avg">
                <input
                  id="avg"
                  type="number"
                  min="0.01"
                  step="0.01"
                  required
                  className={inputClass}
                  value={avgCost}
                  onChange={(e) => setAvgCost(e.target.value)}
                />
              </Field>
            </div>
            <Field label="Purchase date (optional)" htmlFor="pdate">
              <input
                id="pdate"
                type="date"
                className={inputClass}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
            <div className="flex gap-3">
              <Button type="submit" disabled={busy || !ticker}>
                {busy ? "Saving…" : editingId ? "Save changes" : "Add position"}
              </Button>
              <Button type="button" variant="ghost" onClick={resetForm}>
                Cancel
              </Button>
            </div>
          </form>
        </Card>
      )}

      {/* Screenshot flow */}
      {mode === "screenshot" && (
        <Card className="max-w-2xl p-6">
          <h2 className="font-display text-lg font-semibold">
            Import from a Thndr screenshot
          </h2>
          {!parsed ? (
            <>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Take a screenshot of your portfolio screen in Thndr and upload
                it. We&apos;ll read the positions out of it — you review and
                confirm every number before anything is saved.
              </p>
              <input
                ref={fileInput}
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) parseScreenshot(f);
                }}
              />
              <div className="mt-5 flex gap-3">
                <Button
                  onClick={() => fileInput.current?.click()}
                  disabled={parsing}
                >
                  {parsing ? "Reading screenshot…" : "Choose screenshot"}
                </Button>
                <Button variant="ghost" onClick={() => setMode("none")}>
                  Cancel
                </Button>
              </div>
            </>
          ) : (
            <>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                Check every row — screenshot reading can misread numbers.
                Fix anything that&apos;s off, then confirm.
              </p>
              <div className="mt-5 space-y-3">
                {parsed.map((p, i) => (
                  <div key={i}>
                    {(p.seen_as || p.matched_name) && (
                      <p className="mb-1 text-xs text-muted">
                        Read as <span className="text-ink">{p.seen_as}</span>
                        {p.matched_name && (
                          <>
                            {" "}
                            → matched to{" "}
                            <span className="text-ink">{p.matched_name}</span>
                          </>
                        )}
                        {!p.matched_name && " — no match found, check the symbol"}
                      </p>
                    )}
                    <div className="grid grid-cols-[1fr_6rem_7rem_auto] items-center gap-2">
                    <input
                      aria-label="Ticker"
                      className={`${inputClass} data uppercase`}
                      value={p.ticker}
                      onChange={(e) =>
                        setParsed(
                          parsed.map((x, j) =>
                            j === i ? { ...x, ticker: e.target.value } : x
                          )
                        )
                      }
                    />
                    <input
                      aria-label="Shares"
                      type="number"
                      className={`${inputClass} data text-right`}
                      value={p.shares || ""}
                      onChange={(e) =>
                        setParsed(
                          parsed.map((x, j) =>
                            j === i ? { ...x, shares: Number(e.target.value) } : x
                          )
                        )
                      }
                    />
                    <input
                      aria-label="Average cost"
                      type="number"
                      step="0.01"
                      className={`${inputClass} data text-right`}
                      value={p.avg_cost || ""}
                      onChange={(e) =>
                        setParsed(
                          parsed.map((x, j) =>
                            j === i ? { ...x, avg_cost: Number(e.target.value) } : x
                          )
                        )
                      }
                    />
                      <button
                        className="text-xs text-muted hover:text-down"
                        onClick={() => setParsed(parsed.filter((_, j) => j !== i))}
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="mt-5 flex gap-3">
                <Button onClick={confirmParsed} disabled={busy}>
                  {busy ? "Saving…" : `Save ${parsed.length} position${parsed.length > 1 ? "s" : ""}`}
                </Button>
                <Button variant="ghost" onClick={() => setParsed(null)}>
                  Start over
                </Button>
              </div>
            </>
          )}
        </Card>
      )}

      {holdings.length > 0 && <InlineDisclaimer />}
    </div>
  );
}
