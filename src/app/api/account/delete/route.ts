import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";

/**
 * Full account deletion. User rows are removed via ON DELETE CASCADE when
 * the auth user is deleted; uploaded files are removed explicitly first.
 */
export async function POST() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in" }, { status: 401 });
  }

  const admin = createAdminClient();

  // Remove uploaded files under the user's folder (charts + screenshots).
  try {
    const { data: files } = await admin.storage
      .from("uploads")
      .list(user.id, { limit: 1000 });
    const paths: string[] = [];
    for (const entry of files ?? []) {
      // Folders need their contents listed one level down.
      const { data: nested } = await admin.storage
        .from("uploads")
        .list(`${user.id}/${entry.name}`, { limit: 1000 });
      if (nested?.length) {
        for (const sub of nested) {
          const { data: deep } = await admin.storage
            .from("uploads")
            .list(`${user.id}/${entry.name}/${sub.name}`, { limit: 1000 });
          if (deep?.length) {
            paths.push(
              ...deep.map((f) => `${user.id}/${entry.name}/${sub.name}/${f.name}`)
            );
          } else {
            paths.push(`${user.id}/${entry.name}/${sub.name}`);
          }
        }
      } else {
        paths.push(`${user.id}/${entry.name}`);
      }
    }
    if (paths.length) {
      await admin.storage.from("uploads").remove(paths);
    }
  } catch (err) {
    console.error("account/delete: storage cleanup failed", err);
    // Continue — orphaned files are preferable to a stuck deletion.
  }

  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    console.error("account/delete: auth deletion failed", error);
    return NextResponse.json({ error: "Deletion failed" }, { status: 500 });
  }

  return NextResponse.json({ ok: true });
}
