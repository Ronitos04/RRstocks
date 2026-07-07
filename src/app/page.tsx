import Image from "next/image";
import Link from "next/link";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export default async function LandingPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (user) {
    redirect("/news");
  }

  return (
    <div className="flex min-h-screen flex-col bg-ink text-paper">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <Image
          src="/logo.png"
          alt="RRstocks"
          width={128}
          height={36}
          className="h-8 w-auto"
          priority
        />
        <Link
          href="/login"
          className="inline-flex items-center rounded-full border border-white/40 px-5 py-2 text-sm font-medium text-white transition-colors hover:border-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
        >
          Sign in
        </Link>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col justify-center px-6 py-24">
        <p className="text-[11px] font-medium uppercase tracking-[0.2em] text-white/50">
          البورصة المصرية · The Egyptian Exchange
        </p>
        <h1 className="mt-6 max-w-3xl font-display text-5xl font-semibold leading-[1.05] tracking-tight sm:text-7xl">
          Read the market.
          <br />
          <span className="text-white/50">Not the noise.</span>
        </h1>
        <p className="mt-8 max-w-xl text-lg leading-relaxed text-white/70">
          Egyptian market news distilled, AI reads of your chart screenshots,
          and your EGX portfolio tracked in one quiet place.
        </p>
        <div className="mt-10 flex flex-wrap gap-3">
          <Link
            href="/signup"
            className="inline-flex items-center rounded-full bg-white px-7 py-3 text-sm font-medium text-black transition-colors hover:bg-white/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            Create account
          </Link>
        </div>

        <dl className="mt-24 grid max-w-3xl gap-10 border-t border-white/15 pt-10 sm:grid-cols-3">
          {[
            ["News", "Daily EGX headlines, summarized in our own words."],
            ["Charts", "Five timeframes in, one structured verdict out."],
            ["Portfolio", "Your holdings against latest prices, with guidance."],
          ].map(([t, d]) => (
            <div key={t}>
              <dt className="font-display text-base font-semibold">{t}</dt>
              <dd className="mt-2 text-sm leading-relaxed text-white/55">
                {d}
              </dd>
            </div>
          ))}
        </dl>
      </main>

      <footer className="mx-auto w-full max-w-6xl px-6 py-8">
        <p className="text-xs leading-relaxed text-white/40">
          RRstocks provides AI-generated analysis for informational purposes
          only. This is not financial advice. Investing involves risk of loss.
        </p>
      </footer>
    </div>
  );
}
