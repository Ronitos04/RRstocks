-- RRstocks — Supabase schema. Run this once in the SQL Editor of your
-- Supabase project (Dashboard -> SQL Editor -> New query -> paste -> Run).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------

create table if not exists public.tickers (
  symbol text primary key,
  company_name text not null,
  company_name_ar text,
  sector text,
  egx30 boolean not null default false,
  active boolean not null default true
);

create table if not exists public.news_articles (
  id uuid primary key default gen_random_uuid(),
  tickers text[],
  headline text not null,
  our_summary text not null,
  source_name text not null,
  source_url text not null unique,
  published_at timestamptz,
  scraped_at timestamptz not null default now()
);
create index if not exists news_articles_published_idx
  on public.news_articles (published_at desc);
create index if not exists news_articles_tickers_idx
  on public.news_articles using gin (tickers);

create table if not exists public.price_snapshots (
  id bigint generated always as identity primary key,
  ticker text not null references public.tickers (symbol),
  price numeric(12, 3) not null,
  as_of timestamptz not null default now()
);
create index if not exists price_snapshots_ticker_asof_idx
  on public.price_snapshots (ticker, as_of desc);

-- Latest price per ticker, used by the app instead of scanning history.
create or replace view public.latest_prices as
  select distinct on (ticker) ticker, price, as_of
  from public.price_snapshots
  order by ticker, as_of desc;

create table if not exists public.chart_analyses (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  ticker text not null,
  image_refs jsonb not null default '{}',
  verdict text not null check (verdict in ('buy', 'hold', 'avoid', 'sell')),
  risk_label text not null check (risk_label in ('low', 'medium', 'high')),
  risk_reason text not null default '',
  per_timeframe_notes jsonb not null default '{}',
  key_levels jsonb not null default '{}',
  invalidation_note text not null default '',
  summary_text text not null default '',
  created_at timestamptz not null default now()
);
create index if not exists chart_analyses_user_idx
  on public.chart_analyses (user_id, created_at desc);

create table if not exists public.portfolio_holdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade default auth.uid(),
  ticker text not null,
  shares numeric(14, 2) not null check (shares > 0),
  avg_cost numeric(12, 3) not null check (avg_cost >= 0),
  purchase_date date,
  source text not null default 'manual' check (source in ('manual', 'screenshot')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists portfolio_holdings_user_idx
  on public.portfolio_holdings (user_id);

create table if not exists public.portfolio_guidance (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  ticker text not null,
  guidance_label text not null check (
    guidance_label in ('hold', 'consider_trimming', 'consider_adding', 'consider_selling')
  ),
  rationale text not null default '',
  generated_at timestamptz not null default now(),
  unique (user_id, ticker)
);

-- Keep only the most recent snapshot per ticker per day beyond 90 days,
-- so the free-tier database doesn't grow unbounded.
create or replace function public.prune_price_snapshots()
returns void
language sql
security definer
set search_path = public
as $$
  delete from public.price_snapshots
  where as_of < now() - interval '90 days';
$$;

-- ---------------------------------------------------------------------------
-- Row-level security
-- ---------------------------------------------------------------------------

alter table public.tickers enable row level security;
alter table public.news_articles enable row level security;
alter table public.price_snapshots enable row level security;
alter table public.chart_analyses enable row level security;
alter table public.portfolio_holdings enable row level security;
alter table public.portfolio_guidance enable row level security;

-- Shared, read-only reference data for all signed-in users.
create policy "tickers readable by authenticated"
  on public.tickers for select to authenticated using (true);
create policy "news readable by authenticated"
  on public.news_articles for select to authenticated using (true);
create policy "prices readable by authenticated"
  on public.price_snapshots for select to authenticated using (true);

-- Private per-user data.
create policy "own chart analyses"
  on public.chart_analyses for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own holdings"
  on public.portfolio_holdings for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy "own guidance"
  on public.portfolio_guidance for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ---------------------------------------------------------------------------
-- Storage: private bucket, per-user folders ( <user_id>/... )
-- ---------------------------------------------------------------------------

insert into storage.buckets (id, name, public)
values ('uploads', 'uploads', false)
on conflict (id) do nothing;

create policy "users manage own upload folder"
  on storage.objects for all to authenticated
  using (
    bucket_id = 'uploads'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'uploads'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

-- ---------------------------------------------------------------------------
-- Seed: EGX starter list (EGX30 core + widely-held names).
-- Extend freely; the app reads whatever is here.
-- ---------------------------------------------------------------------------

insert into public.tickers (symbol, company_name, company_name_ar, sector, egx30) values
  ('COMI', 'Commercial International Bank', 'البنك التجاري الدولي', 'Banks', true),
  ('FWRY', 'Fawry for Banking Technology', 'فوري لتكنولوجيا البنوك والمدفوعات', 'Fintech', true),
  ('TMGH', 'Talaat Moustafa Group', 'مجموعة طلعت مصطفى', 'Real Estate', true),
  ('HRHO', 'EFG Holding', 'إي إف چي القابضة', 'Financial Services', true),
  ('SWDY', 'Elsewedy Electric', 'السويدي إليكتريك', 'Industrials', true),
  ('ABUK', 'Abu Qir Fertilizers', 'أبو قير للأسمدة', 'Chemicals', true),
  ('MFPC', 'Misr Fertilizers Production (MOPCO)', 'موبكو', 'Chemicals', true),
  ('ETEL', 'Telecom Egypt', 'المصرية للاتصالات', 'Telecom', true),
  ('EAST', 'Eastern Company', 'الشرقية للدخان', 'Consumer Staples', true),
  ('ESRS', 'Ezz Steel', 'حديد عز', 'Basic Resources', true),
  ('ORWE', 'Oriental Weavers', 'النساجون الشرقيون', 'Consumer Durables', true),
  ('AMOC', 'Alexandria Mineral Oils', 'الإسكندرية للزيوت المعدنية', 'Energy', true),
  ('SKPC', 'Sidi Kerir Petrochemicals', 'سيدي كرير للبتروكيماويات', 'Chemicals', true),
  ('HELI', 'Heliopolis Housing', 'مصر الجديدة للإسكان والتعمير', 'Real Estate', false),
  ('MASR', 'Madinet Masr', 'مدينة مصر للإسكان والتعمير', 'Real Estate', true),
  ('PHDC', 'Palm Hills Developments', 'بالم هيلز للتعمير', 'Real Estate', true),
  ('OCDI', 'SODIC', 'سوديك', 'Real Estate', false),
  ('EKHO', 'EK Holding (USD)', 'القابضة المصرية الكويتية', 'Diversified', true),
  ('CLHO', 'Cleopatra Hospitals', 'مستشفيات كليوباترا', 'Healthcare', false),
  ('ISPH', 'Ibnsina Pharma', 'ابن سينا فارما', 'Healthcare', false),
  ('ADIB', 'Abu Dhabi Islamic Bank Egypt', 'مصرف أبوظبي الإسلامي مصر', 'Banks', true),
  ('CIEB', 'Credit Agricole Egypt', 'كريدي أجريكول مصر', 'Banks', false),
  ('FAIT', 'Faisal Islamic Bank (USD)', 'بنك فيصل الإسلامي', 'Banks', false),
  ('JUFO', 'Juhayna Food Industries', 'جهينة للصناعات الغذائية', 'Consumer Staples', true),
  ('EFIH', 'e-finance', 'إي فاينانس للاستثمارات', 'Fintech', true),
  ('BTFH', 'Beltone Holding', 'بلتون القابضة', 'Financial Services', true),
  ('ORAS', 'Orascom Construction', 'أوراسكوم كونستراكشون', 'Construction', true),
  ('ORHD', 'Orascom Development Egypt', 'أوراسكوم للتنمية مصر', 'Real Estate', true),
  ('EMFD', 'Emaar Misr', 'إعمار مصر للتنمية', 'Real Estate', false),
  ('GBCO', 'GB Corp', 'جي بي كورب', 'Automotive', true),
  ('CCAP', 'Qalaa Holdings', 'القلعة للاستشارات المالية', 'Diversified', false),
  ('RMDA', 'Rameda Pharmaceuticals', 'راميدا للصناعات الدوائية', 'Healthcare', false),
  ('ATQA', 'Misr National Steel (Ataqa)', 'مصر الوطنية للصلب - عتاقة', 'Basic Resources', false),
  ('MTIE', 'MM Group', 'إم إم جروب للصناعة والتجارة العالمية', 'Consumer Durables', false),
  ('AMER', 'Amer Group', 'عامر جروب', 'Real Estate', false),
  ('SUGR', 'Delta Sugar', 'الدلتا للسكر', 'Consumer Staples', false),
  ('EGAL', 'Egypt Aluminum', 'مصر للألومنيوم', 'Basic Resources', false),
  ('EGCH', 'Egyptian Chemical Industries (KIMA)', 'كيما', 'Chemicals', false),
  ('POUL', 'Cairo Poultry', 'القاهرة للدواجن', 'Consumer Staples', false),
  ('EGTS', 'Egyptian Resorts', 'المصرية للمنتجعات السياحية', 'Tourism', false)
on conflict (symbol) do nothing;
