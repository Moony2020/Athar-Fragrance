"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

import { recordAdminActivity } from "@/server/admin/admin-session-activity";
import styles from "./admin.module.css";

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
  return <button className={styles.sessionRefresh} type="button" disabled={pending} onClick={confirmActivity} aria-label={pending ? "Refreshing admin session" : "Refresh admin session"} title={pending ? "Refreshing admin session" : "Refresh admin session"}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 11a8 8 0 0 0-14.9-4.8L3 9"/><path d="M3 4v5h5"/><path d="M4 13a8 8 0 0 0 14.9 4.8L21 15"/><path d="M21 20v-5h-5"/></svg>
  </button>;
}
