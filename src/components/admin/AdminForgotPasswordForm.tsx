"use client";

import { useState, type FormEvent } from "react";
import styles from "@/app/admin/login/admin-login.module.css";

export function AdminForgotPasswordForm() {
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setMessage(""); setError(""); setPending(true);
    try {
      const response = await fetch("/api/admin/auth/forgot-password", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: new FormData(event.currentTarget).get("email") }),
        cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
      });
      if (!response.ok) throw new Error("Password reset is temporarily unavailable. Please try again later.");
      setMessage("If an Admin account exists for this email, we’ve sent reset instructions. Check your inbox and spam folder.");
    } catch {
      setError("Password reset is temporarily unavailable. Please try again later.");
    } finally { setPending(false); }
  }

  return <form className={styles.form} onSubmit={submit} aria-busy={pending}>
    <label htmlFor="admin-reset-email">Email</label>
    <input id="admin-reset-email" name="email" type="email" autoComplete="username" required />
    {message && <p className={styles.status} role="status">{message}</p>}
    {error && <p className={styles.error} role="alert">{error}</p>}
    <button className={styles.submit} type="submit" disabled={pending}>{pending ? "Sending…" : "Send reset link"}</button>
  </form>;
}
