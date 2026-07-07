export type Ticker = {
  symbol: string;
  company_name: string;
  company_name_ar: string | null;
  sector: string | null;
  active: boolean;
};

export type NewsArticle = {
  id: string;
  tickers: string[] | null;
  headline: string;
  our_summary: string;
  source_name: string;
  source_url: string;
  published_at: string | null;
  scraped_at: string;
};

export type PriceSnapshot = {
  ticker: string;
  price: number;
  as_of: string;
};

export const TIMEFRAMES = ["day", "week", "month", "6m", "year"] as const;
export type Timeframe = (typeof TIMEFRAMES)[number];

export const TIMEFRAME_LABELS: Record<Timeframe, string> = {
  day: "Daily",
  week: "Weekly",
  month: "Monthly",
  "6m": "6-Month",
  year: "Yearly",
};

export type Verdict = "buy" | "hold" | "avoid" | "sell";
export type RiskLabel = "low" | "medium" | "high";

export type KeyLevels = {
  support: string;
  resistance: string;
  /** Price range where accumulating makes sense (added later; old rows lack these). */
  buy_zone?: string;
  /** The condition to wait for before entering, e.g. "pullback to 120 with volume drying up". */
  entry_signal?: string;
  /** Upside price targets, nearest first. */
  targets?: string[];
  /** Where to exit if the read is wrong. */
  stop_loss?: string;
};

export type ChartAnalysis = {
  id: string;
  user_id: string;
  ticker: string;
  image_refs: Partial<Record<Timeframe, string>>;
  verdict: Verdict;
  risk_label: RiskLabel;
  risk_reason: string;
  per_timeframe_notes: Partial<Record<Timeframe, string>>;
  key_levels: KeyLevels;
  invalidation_note: string;
  summary_text: string;
  created_at: string;
};

export type Holding = {
  id: string;
  user_id: string;
  ticker: string;
  shares: number;
  avg_cost: number;
  purchase_date: string | null;
  source: "manual" | "screenshot";
  created_at: string;
  updated_at: string;
};

export type GuidanceLabel =
  | "hold"
  | "consider_trimming"
  | "consider_adding"
  | "consider_selling";

export const GUIDANCE_LABELS: Record<GuidanceLabel, string> = {
  hold: "Hold",
  consider_trimming: "Consider trimming",
  consider_adding: "Consider adding",
  consider_selling: "Consider selling",
};

export type PortfolioGuidance = {
  id: string;
  user_id: string;
  ticker: string;
  guidance_label: GuidanceLabel;
  rationale: string;
  generated_at: string;
};

export type ParsedHolding = {
  ticker: string;
  shares: number;
  avg_cost: number;
  /** What the screenshot actually showed (fund/company name as printed). */
  seen_as?: string;
  /** Name of the instrument the ticker was matched to, for user confirmation. */
  matched_name?: string;
};
