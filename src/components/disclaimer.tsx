/**
 * Compliance copy. The inline variant is required on Chart Analyzer results
 * and Portfolio Guidance — not only in the footer.
 */
export function InlineDisclaimer() {
  return (
    <p className="rounded-lg bg-soft px-4 py-3 text-xs leading-relaxed text-muted">
      This is an AI-generated read, not licensed financial advice, and it
      carries real uncertainty. Do your own research and understand the risk
      before trading.
    </p>
  );
}

export function FooterDisclaimer() {
  return (
    <footer className="mt-auto border-t border-hairline">
      <div className="mx-auto max-w-6xl px-6 py-6">
        <p className="text-xs leading-relaxed text-muted">
          RRstocks provides AI-generated analysis for informational purposes
          only. This is not financial advice. Investing involves risk of loss.
          Do your own research. News summaries are AI-generated — follow the
          source links for full context.
        </p>
      </div>
    </footer>
  );
}
