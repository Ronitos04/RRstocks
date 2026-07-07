"use client";

import { useMemo, useRef, useState } from "react";
import { inputClass } from "@/components/ui";
import type { Ticker } from "@/lib/types";

/**
 * Searchable EGX ticker picker. Matches on symbol, English and Arabic name.
 */
export function TickerSelect({
  tickers,
  value,
  onChange,
  placeholder = "Search ticker or company…",
}: {
  tickers: Ticker[];
  value: string;
  onChange: (symbol: string) => void;
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  const selected = tickers.find((t) => t.symbol === value);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return tickers.slice(0, 8);
    return tickers
      .filter(
        (t) =>
          t.symbol.toLowerCase().includes(q) ||
          t.company_name.toLowerCase().includes(q) ||
          (t.company_name_ar ?? "").includes(query.trim())
      )
      .slice(0, 8);
  }, [tickers, query]);

  return (
    <div className="relative" ref={wrapRef}>
      {selected && !open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex w-full items-baseline justify-between rounded-lg border border-ink px-3 py-2 text-left"
        >
          <span>
            {selected.symbol.startsWith("FUND-") ? (
              <>
                <span className="text-sm font-medium">
                  {selected.company_name}
                </span>
                <span className="ml-3 rounded-full border border-hairline px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted">
                  Fund
                </span>
              </>
            ) : (
              <>
                <span className="data text-sm font-semibold">
                  {selected.symbol}
                </span>
                <span className="ml-3 text-sm text-muted">
                  {selected.company_name}
                </span>
              </>
            )}
          </span>
          <span className="text-xs text-muted">Change</span>
        </button>
      ) : (
        <input
          type="text"
          className={inputClass}
          placeholder={placeholder}
          value={query}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
          }}
        />
      )}

      {open && results.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-auto rounded-lg border border-hairline bg-paper py-1 shadow-[0_8px_30px_rgba(0,0,0,0.08)]">
          {results.map((t) => (
            <li key={t.symbol}>
              <button
                type="button"
                className="flex w-full items-baseline justify-between px-3 py-2 text-left hover:bg-soft"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(t.symbol);
                  setQuery("");
                  setOpen(false);
                }}
              >
                <span>
                  {t.symbol.startsWith("FUND-") ? (
                    <>
                      <span className="text-sm font-medium">
                        {t.company_name}
                      </span>
                      <span className="ml-3 rounded-full border border-hairline px-2 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted">
                        Fund
                      </span>
                    </>
                  ) : (
                    <>
                      <span className="data text-sm font-semibold">
                        {t.symbol}
                      </span>
                      <span className="ml-3 text-sm text-muted">
                        {t.company_name}
                      </span>
                    </>
                  )}
                </span>
                {t.company_name_ar && (
                  <span className="ml-3 shrink-0 text-xs text-muted" dir="rtl">
                    {t.company_name_ar}
                  </span>
                )}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
