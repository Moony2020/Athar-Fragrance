"use client";

import Link from "next/link";
import { signOut } from "next-auth/react";
import { useState, useRef, useEffect } from "react";

import { recordAdminActivity } from "@/server/admin/admin-session-activity";
import styles from "./admin.module.css";

export function AdminAccountMenu({ initial = "AD", roleTitle = "Store Owner" }: { initial?: string; roleTitle?: string }) {
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function handleClickOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, [open]);

  async function keepSessionActive() {
    setPending(true);
    try {
      if (!await recordAdminActivity()) await signOut({ callbackUrl: "/admin/login" });
    } catch {
      await signOut({ callbackUrl: "/admin/login" });
    } finally {
      setPending(false);
      setOpen(false);
    }
  }

  // Display "AD" (from the approved design reference) instead of arbitrary email initial like "U"
  const displayAvatar = !initial || initial === "U" ? "AD" : initial;

  return (
    <div className={styles.accountMenu} ref={menuRef}>
      <button
        className={styles.accountTrigger}
        type="button"
        aria-haspopup="true"
        aria-controls="admin-account-options"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className={styles.avatar} aria-hidden="true">{displayAvatar}</span>
        <div className={styles.accountText}>
          <span className={styles.accountName}>Admin</span>
          <span className={styles.accountRole}>{roleTitle}</span>
        </div>
      </button>
      {open && (
        <nav id="admin-account-options" className={styles.accountDropdown} aria-label="Admin account">
          <Link href="/admin/change-password" onClick={() => setOpen(false)}>
            Change password
          </Link>
          <button type="button" disabled={pending} onClick={keepSessionActive}>
            {pending ? "Refreshing…" : "Keep session active"}
          </button>
          <button type="button" onClick={() => signOut({ callbackUrl: "/admin/login" })}>
            Sign out
          </button>
        </nav>
      )}
    </div>
  );
}
