import { redirect } from "next/navigation";
import { AppNav } from "@/components/nav";
import { FooterDisclaimer } from "@/components/disclaimer";
import { createClient } from "@/lib/supabase/server";

export default async function AppLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <div className="flex min-h-screen flex-col">
      <AppNav email={user.email ?? ""} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12">
        {children}
      </main>
      <FooterDisclaimer />
    </div>
  );
}
