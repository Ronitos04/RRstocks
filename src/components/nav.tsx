"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

const LINKS = [
  { href: "/news", label: "News" },
  { href: "/analyzer", label: "Chart Analyzer" },
  { href: "/portfolio", label: "Portfolio" },
];

export function AppNav({ email }: { email: string }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);

  async function signOut() {
    await createClient().auth.signOut();
    router.push("/login");
    router.refresh();
  }

  const links = LINKS.map((l) => {
    const active = pathname.startsWith(l.href);
    return (
      <Link
        key={l.href}
        href={l.href}
        onClick={() => setOpen(false)}
        className={`rounded-full px-4 py-1.5 text-sm transition-colors ${
          active
            ? "bg-paper font-medium text-ink"
            : "text-white/70 hover:text-white"
        }`}
      >
        {l.label}
      </Link>
    );
  });

  return (
    <nav className="sticky top-0 z-40 bg-ink text-paper">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-6">
        <Link href="/news" className="flex shrink-0 items-center gap-2">
          <Image
            src="/logo.png"
            alt="RRstocks"
            width={112}
            height={32}
            className="h-7 w-auto"
            priority
          />
        </Link>

        <div className="hidden items-center gap-1 md:flex">{links}</div>

        <div className="hidden items-center gap-4 md:flex">
          <Link
            href="/settings"
            className={`text-sm transition-colors ${
              pathname.startsWith("/settings")
                ? "text-white"
                : "text-white/70 hover:text-white"
            }`}
          >
            Settings
          </Link>
          <button
            onClick={signOut}
            className="rounded-full border border-white/25 px-4 py-1.5 text-sm text-white/90 transition-colors hover:border-white hover:text-white"
          >
            Sign out
          </button>
        </div>

        <button
          className="md:hidden"
          onClick={() => setOpen(!open)}
          aria-label="Toggle menu"
          aria-expanded={open}
        >
          <span className="block h-px w-6 bg-white" />
          <span className="mt-1.5 block h-px w-6 bg-white" />
        </button>
      </div>

      {open && (
        <div className="border-t border-white/10 px-6 py-4 md:hidden">
          <div className="flex flex-col items-start gap-3">
            {links}
            <Link
              href="/settings"
              onClick={() => setOpen(false)}
              className="px-4 text-sm text-white/70"
            >
              Settings
            </Link>
            <button
              onClick={signOut}
              className="px-4 text-sm text-white/70"
            >
              Sign out ({email})
            </button>
          </div>
        </div>
      )}
    </nav>
  );
}
