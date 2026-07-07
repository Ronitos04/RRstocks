# RRstocks

AI-assisted analysis for the Egyptian Exchange (EGX): aggregated market news,
chart reads from screenshots, and per-user portfolio tracking. Built for a
small private group — each user has their own account and portfolio; news and
prices are shared.

**Stack:** Next.js (App Router, TypeScript) · Tailwind CSS · Supabase (Postgres,
Auth, Storage) · Groq (vision + text models via the OpenAI-compatible API) ·
Vercel (Hobby tier, daily crons).

---

## Setup

### 1. Supabase (free tier)

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New query**, paste the contents of
   [`supabase/schema.sql`](supabase/schema.sql), and run it. This creates all
   tables, row-level security, the private `uploads` storage bucket, and seeds
   ~40 EGX tickers.
3. In **Authentication → Providers**, keep Email enabled (email confirmation
   on by default).
4. In **Authentication → URL Configuration**, set the Site URL to your
   deployed domain (and add `http://localhost:3000` for local dev).
5. Copy from **Project Settings → API**: the project URL, `anon` key, and
   `service_role` key.

### 2. Groq

1. Get a free API key at [console.groq.com/keys](https://console.groq.com/keys).
2. After setting `.env.local`, run `npm run check:models` to list the models
   your key can access. Model IDs rotate — if either default is gone, set
   `GROQ_VISION_MODEL` / `GROQ_TEXT_MODEL` (no code change needed).
   - Vision (chart + screenshot reading): a Llama 4 family model
     (Scout/Maverick). Requests are capped at 5 images — exactly the 5
     chart timeframes, sent in one call.
   - Text (news summaries, portfolio guidance): any fast production text
     model.
3. Free-tier rate limits are real. The app retries once on 429 and returns a
   polite "try again in a minute" instead of erroring hard, but if your group
   grows, space out "Refresh guidance" clicks.

### 3. Local dev

```bash
cp .env.example .env.local   # fill in the values
npm install
npm run dev
```

### 4. Deploy on Vercel

1. Push this repo to GitHub, import it in Vercel.
2. Add all env vars from `.env.example` in the Vercel project settings,
   including `CRON_SECRET` (any long random string — Vercel Cron sends it
   as `Authorization: Bearer <CRON_SECRET>` automatically).
3. `vercel.json` schedules two daily crons (the Hobby-tier ceiling is one run
   per day per cron):
   - `/api/cron/news` at 05:00 UTC — fetch + summarize news feeds.
   - `/api/cron/prices` at 13:00 UTC — after EGX close, snapshot prices.
4. The UI always shows "last updated" / "as of" timestamps. Daily is the
   honest cadence on the free tier; nothing pretends to be real-time.

You can trigger either job manually:

```bash
curl -H "Authorization: Bearer $CRON_SECRET" https://your-app.vercel.app/api/cron/news
```

---

## How the data flows

- **News** — `src/lib/news.ts` lists RSS sources (edit freely; dead feeds are
  skipped). The cron summarizes new items with Groq **in our own words** —
  headline, summary, source link only; article bodies are never stored or
  shown. Ticker tagging is model + keyword matching.
- **Prices** — there is no free official EGX API. The cron pulls last-traded
  prices from Mubasher's public Egypt equities data into `price_snapshots`;
  the app reads the `latest_prices` view. Tickers held by users and EGX30
  names are prioritized. If the endpoint drifts, fix the candidates in
  `src/app/api/cron/prices/route.ts`.
- **Chart Analyzer** — up to 5 screenshots go to a Groq vision model in a
  single request; the structured JSON reply (verdict / risk / levels /
  invalidation / summary) is stored per user with the original images.
- **Portfolio** — manual CRUD or Thndr-screenshot parsing with a mandatory
  review step before anything is saved. Guidance combines last price, cost
  basis, latest chart read, and recent headlines — always phrased as
  "consider", never as an instruction.

## Deliberate non-goals

- No Thndr account connection — no such API exists for retail users.
- No real-time EGX data, no trade execution, no promised returns.
- Disclaimers are rendered inline on analyzer results and portfolio guidance,
  not just in the footer.
