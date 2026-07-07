"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button, Card, ErrorNote, Field, inputClass, PageTitle } from "@/components/ui";
import { createClient } from "@/lib/supabase/client";

export default function SettingsPage() {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [pwMessage, setPwMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [pwBusy, setPwBusy] = useState(false);

  const [confirmText, setConfirmText] = useState("");
  const [delError, setDelError] = useState("");
  const [delBusy, setDelBusy] = useState(false);

  async function changePassword(e: React.FormEvent) {
    e.preventDefault();
    setPwBusy(true);
    setPwMessage(null);
    const { error } = await createClient().auth.updateUser({ password });
    setPwBusy(false);
    if (error) {
      setPwMessage({ ok: false, text: error.message });
      return;
    }
    setPassword("");
    setPwMessage({ ok: true, text: "Password updated." });
  }

  async function deleteAccount() {
    setDelBusy(true);
    setDelError("");
    const res = await fetch("/api/account/delete", { method: "POST" });
    if (!res.ok) {
      const body = await res.json().catch(() => null);
      setDelError(body?.error ?? "Deletion failed. Try again.");
      setDelBusy(false);
      return;
    }
    await createClient().auth.signOut();
    router.push("/");
  }

  return (
    <div className="max-w-lg">
      <PageTitle title="Settings" />

      <Card className="p-6">
        <h2 className="font-display text-lg font-semibold">Change password</h2>
        <form onSubmit={changePassword} className="mt-5 space-y-4">
          <Field label="New password" htmlFor="newpw" hint="At least 8 characters.">
            <input
              id="newpw"
              type="password"
              required
              minLength={8}
              autoComplete="new-password"
              className={inputClass}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          {pwMessage && (
            <p className={`text-sm ${pwMessage.ok ? "text-up" : "text-down"}`}>
              {pwMessage.text}
            </p>
          )}
          <Button type="submit" disabled={pwBusy}>
            {pwBusy ? "Updating…" : "Update password"}
          </Button>
        </form>
      </Card>

      <Card className="mt-8 border-down/30 p-6">
        <h2 className="font-display text-lg font-semibold text-down">
          Delete account
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Permanently removes your account, portfolio, chart analyses, and
          uploaded images. This cannot be undone.
        </p>
        <Field label='Type "DELETE" to confirm' htmlFor="confirm">
          <input
            id="confirm"
            type="text"
            className={`${inputClass} mt-3`}
            value={confirmText}
            onChange={(e) => setConfirmText(e.target.value)}
          />
        </Field>
        <ErrorNote>{delError}</ErrorNote>
        <Button
          variant="danger"
          className="mt-4"
          disabled={confirmText !== "DELETE" || delBusy}
          onClick={deleteAccount}
        >
          {delBusy ? "Deleting…" : "Delete my account"}
        </Button>
      </Card>
    </div>
  );
}
