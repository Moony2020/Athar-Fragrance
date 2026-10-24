"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { recordAdminActivity } from "@/server/admin/admin-session-activity";

export function AdminSessionActivityButton() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  async function confirmActivity() {
    setPending(true);
    try {
      if (!await recordAdminActivity()) router.replace("/admin/login");
    } catch { router.replace("/admin/login"); }
    finally { setPending(false); }
  }
  return <button type="button" disabled={pending} onClick={confirmActivity}>
    {pending ? "Checking session…" : "Continue admin session"}
  </button>;
}
