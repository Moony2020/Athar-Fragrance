"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import styles from "@/app/admin/login/admin-login.module.css";

export function AdminResetPasswordForm({ token }: { token: string }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmationVisible, setConfirmationVisible] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(""); setPending(true);
    const formElement = event.currentTarget;
    const form = new FormData(formElement);
    const password = form.get("password");
    if (password !== form.get("confirmPassword")) {
      setError("The passwords do not match."); setPending(false); return;
    }
    try {
      const response = await fetch("/api/admin/auth/reset-password", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, password }),
        cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
      });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "This reset link is invalid or expired.");
      formElement.reset();
      router.replace("/admin/login?passwordReset=success");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "This reset link is invalid or expired.");
    } finally { setPending(false); }
  }

  return <form className={styles.form} onSubmit={submit} aria-busy={pending}>
    <label htmlFor="admin-new-password">New password</label>
    <div className={styles.passwordField}>
      <input id="admin-new-password" name="password" type={passwordVisible ? "text" : "password"} minLength={12} maxLength={128} autoComplete="new-password" required disabled={!token || pending} />
      <button className={styles.passwordToggle} type="button" onClick={() => setPasswordVisible((visible) => !visible)} aria-label={passwordVisible ? "Hide new password" : "Show new password"} aria-pressed={passwordVisible}>
        <VisibilityIcon visible={passwordVisible} />
      </button>
    </div>
    <label htmlFor="admin-confirm-password">Confirm new password</label>
    <div className={styles.passwordField}>
      <input id="admin-confirm-password" name="confirmPassword" type={confirmationVisible ? "text" : "password"} minLength={12} maxLength={128} autoComplete="new-password" required disabled={!token || pending} />
      <button className={styles.passwordToggle} type="button" onClick={() => setConfirmationVisible((visible) => !visible)} aria-label={confirmationVisible ? "Hide confirmation password" : "Show confirmation password"} aria-pressed={confirmationVisible}>
        <VisibilityIcon visible={confirmationVisible} />
      </button>
    </div>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {!token && <p className={styles.error} role="alert">This reset link is invalid or expired.</p>}
    <button className={styles.submit} type="submit" disabled={!token || pending}>{pending ? "Updating…" : "Update password"}</button>
  </form>;
}

function VisibilityIcon({ visible }: { visible: boolean }) {
  return visible
    ? <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m3 3 18 18" /><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.1A10.8 10.8 0 0 1 12 4.9c5.1 0 8.7 4.6 9.7 7.1a11.8 11.8 0 0 1-3.2 4.2" /><path d="M6.2 6.2A11.8 11.8 0 0 0 2.3 12C3.3 14.5 6.9 19.1 12 19.1c1.1 0 2.1-.2 3-.5" /></svg>
    : <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2.3 12C3.3 9.5 6.9 4.9 12 4.9S20.7 9.5 21.7 12c-1 2.5-4.6 7.1-9.7 7.1S3.3 14.5 2.3 12Z" /><circle cx="12" cy="12" r="2.8" /></svg>;
}
