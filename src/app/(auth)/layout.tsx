import Image from "next/image";
import Link from "next/link";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="flex min-h-screen flex-col">
      <header className="bg-ink">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-6">
          <Link href="/">
            <Image
              src="/logo.png"
              alt="RRstocks"
              width={112}
              height={32}
              className="h-7 w-auto"
              priority
            />
          </Link>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center px-6 py-16">
        {children}
      </main>
    </div>
  );
}
