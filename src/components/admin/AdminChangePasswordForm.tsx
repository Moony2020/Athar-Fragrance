"use client";

import { useState, type FormEvent } from "react";
import { signOut } from "next-auth/react";
import styles from "@/app/admin/login/admin-login.module.css";

export function AdminChangePasswordForm() {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [visible, setVisible] = useState({ current: false, next: false, confirm: false });

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const currentPassword = form.get("currentPassword");
    const newPassword = form.get("newPassword");
    if (newPassword !== form.get("confirmPassword")) {
      setError("The new passwords do not match.");
      setPending(false);
      return;
    }

    try {
      const response = await fetch("/api/admin/auth/change-password", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
        cache: "no-store",
        credentials: "same-origin",
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Password change is temporarily unavailable.");
      formElement.reset();
      await signOut({ callbackUrl: "/admin/login?passwordChanged=success" });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Password change is temporarily unavailable.");
      setPending(false);
    }
  }

  return <form className={styles.form} onSubmit={submit} aria-busy={pending}>
    <label htmlFor="admin-current-password">Current password</label>
    <PasswordField id="admin-current-password" name="currentPassword" autoComplete="current-password" visible={visible.current} onToggle={() => setVisible((state) => ({ ...state, current: !state.current }))} disabled={pending} />
    <label htmlFor="admin-new-password">New password</label>
    <PasswordField id="admin-new-password" name="newPassword" autoComplete="new-password" visible={visible.next} onToggle={() => setVisible((state) => ({ ...state, next: !state.next }))} disabled={pending} />
    <label htmlFor="admin-confirm-password">Confirm new password</label>
    <PasswordField id="admin-confirm-password" name="confirmPassword" autoComplete="new-password" visible={visible.confirm} onToggle={() => setVisible((state) => ({ ...state, confirm: !state.confirm }))} disabled={pending} />
    <p className={styles.hint}>Use at least 12 characters and include at least one letter.</p>
    {error && <p className={styles.error} role="alert">{error}</p>}
    <button className={styles.submit} type="submit" disabled={pending}>{pending ? "Updating…" : "Update password"}</button>
  </form>;
}

function PasswordField({ id, name, autoComplete, visible, onToggle, disabled }: {
  id: string; name: string; autoComplete: string; visible: boolean; onToggle: () => void; disabled: boolean;
}) {
  return <div className={styles.passwordField}>
    <input id={id} name={name} type={visible ? "text" : "password"} minLength={name === "currentPassword" ? undefined : 12} maxLength={128} autoComplete={autoComplete} required disabled={disabled} />
    <button className={styles.passwordToggle} type="button" onClick={onToggle} aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible} disabled={disabled}>
      {visible ? <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m3 3 18 18"/><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8"/><path d="M9.9 5.1A10.8 10.8 0 0 1 12 4.9c5.1 0 8.7 4.6 9.7 7.1a11.8 11.8 0 0 1-3.2 4.2"/><path d="M6.2 6.2A11.8 11.8 0 0 0 2.3 12C3.3 14.5 6.9 19.1 12 19.1c1.1 0 2.1-.2 3-.5"/></svg> : <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2.3 12C3.3 9.5 6.9 4.9 12 4.9S20.7 9.5 21.7 12c-1 2.5-4.6 7.1-9.7 7.1S3.3 14.5 2.3 12Z"/><circle cx="12" cy="12" r="2.8"/></svg>}
    </button>
  </div>;
}
