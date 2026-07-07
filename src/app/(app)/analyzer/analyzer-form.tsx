"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { Button, ErrorNote, Eyebrow } from "@/components/ui";
import { TickerSelect } from "@/components/ticker-select";
import { TIMEFRAMES, TIMEFRAME_LABELS, type Ticker, type Timeframe } from "@/lib/types";

const MAX_MB = 4;

export function AnalyzerForm({ tickers }: { tickers: Ticker[] }) {
  const router = useRouter();
  const [ticker, setTicker] = useState("");
  const [files, setFiles] = useState<Partial<Record<Timeframe, File>>>({});
  const [previews, setPreviews] = useState<Partial<Record<Timeframe, string>>>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const inputs = useRef<Partial<Record<Timeframe, HTMLInputElement | null>>>({});

  const count = Object.keys(files).length;

  function setFile(tf: Timeframe, file: File | null) {
    setError("");
    setFiles((prev) => {
      const next = { ...prev };
      if (file) next[tf] = file;
      else delete next[tf];
      return next;
    });
    setPreviews((prev) => {
      const next = { ...prev };
      if (prev[tf]) URL.revokeObjectURL(prev[tf]!);
      if (file) next[tf] = URL.createObjectURL(file);
      else delete next[tf];
      return next;
    });
  }

  function pick(tf: Timeframe, list: FileList | null) {
    const file = list?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("That file isn't an image. Upload a chart screenshot (PNG or JPG).");
      return;
    }
    if (file.size > MAX_MB * 1024 * 1024) {
      setError(`Images must be under ${MAX_MB} MB. Crop or compress the screenshot and try again.`);
      return;
    }
    setFile(tf, file);
  }

  async function submit() {
    if (!ticker) {
      setError("Pick a ticker first.");
      return;
    }
    if (count === 0) {
      setError("Upload at least one chart screenshot.");
      return;
    }
    setBusy(true);
    setError("");

    const form = new FormData();
    form.set("ticker", ticker);
    for (const tf of TIMEFRAMES) {
      if (files[tf]) form.set(tf, files[tf]!);
    }

    const res = await fetch("/api/analyze", { method: "POST", body: form });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setError(body?.error ?? "Analysis failed. Try again in a minute.");
      setBusy(false);
      return;
    }
    const { id } = await res.json();
    router.push(`/analyzer/${id}`);
  }

  return (
    <div className="space-y-8">
      <div className="max-w-md">
        <Eyebrow className="mb-2">1 — Stock</Eyebrow>
        <TickerSelect tickers={tickers} value={ticker} onChange={setTicker} />
      </div>

      <div>
        <Eyebrow className="mb-2">2 — Chart screenshots</Eyebrow>
        <p className="mb-4 max-w-xl text-sm text-muted">
          One screenshot per timeframe, from Thndr or any charting app. All
          five give the most complete read — fewer works, with less context.
        </p>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
          {TIMEFRAMES.map((tf) => (
            <div key={tf}>
              <input
                ref={(el) => {
                  inputs.current[tf] = el;
                }}
                type="file"
                accept="image/*"
                className="sr-only"
                id={`file-${tf}`}
                onChange={(e) => pick(tf, e.target.files)}
              />
              <button
                type="button"
                onClick={() => inputs.current[tf]?.click()}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  pick(tf, e.dataTransfer.files);
                }}
                className={`group relative flex aspect-[4/5] w-full flex-col items-center justify-center overflow-hidden rounded-xl border text-center transition-colors ${
                  files[tf]
                    ? "border-ink"
                    : "border-dashed border-hairline hover:border-muted"
                }`}
              >
                {previews[tf] ? (
                  <>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={previews[tf]}
                      alt={`${TIMEFRAME_LABELS[tf]} chart`}
                      className="absolute inset-0 h-full w-full object-cover"
                    />
                    <span className="absolute inset-x-0 bottom-0 bg-ink/80 py-1 text-[11px] font-medium uppercase tracking-wider text-paper">
                      {TIMEFRAME_LABELS[tf]}
                    </span>
                  </>
                ) : (
                  <>
                    <span className="font-display text-2xl text-hairline transition-colors group-hover:text-muted">
                      +
                    </span>
                    <span className="mt-1 text-[11px] font-medium uppercase tracking-wider text-muted">
                      {TIMEFRAME_LABELS[tf]}
                    </span>
                  </>
                )}
              </button>
              {files[tf] && (
                <button
                  type="button"
                  className="mt-1 w-full text-center text-xs text-muted hover:text-down"
                  onClick={() => setFile(tf, null)}
                >
                  Remove
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      <div className="space-y-3">
        <ErrorNote>{error}</ErrorNote>
        {count > 0 && count < 5 && (
          <p className="text-sm text-muted">
            {count} of 5 timeframes uploaded — the analysis will note the gaps.
          </p>
        )}
        <Button onClick={submit} disabled={busy}>
          {busy ? "Reading the charts…" : "Analyze"}
        </Button>
        {busy && (
          <p className="text-sm text-muted">
            Sending {count} chart{count > 1 ? "s" : ""} to the model. This
            usually takes 10–30 seconds.
          </p>
        )}
      </div>
    </div>
  );
}
