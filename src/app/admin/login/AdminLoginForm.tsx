"use client";

import { type FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signIn } from "next-auth/react";

import styles from "./admin-login.module.css";

export function AdminLoginForm() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  const [visible, setVisible] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setPending(true);
    try {
      const form = new FormData(event.currentTarget);
      const result = await signIn("admin-credentials", {
        email: form.get("email"), password: form.get("password"), redirect: false,
      });
      if (!result || result.error) {
        setError("Unable to sign in. Check your credentials and try again later.");
        setPending(false);
        return;
      }
      router.replace("/admin");
      router.refresh();
    } catch {
      setError("Unable to sign in. Check your credentials and try again later.");
      setPending(false);
    }
  }

  return (
    <form className={styles.form} onSubmit={submit} aria-busy={pending}>
      <label htmlFor="admin-email">Email</label>
      <input id="admin-email" name="email" type="email" autoComplete="username" required />
      <label htmlFor="admin-password">Password</label>
      <div className={styles.passwordField}>
        <input id="admin-password" name="password" type={visible ? "text" : "password"} autoComplete="current-password" required />
        <button className={styles.passwordToggle} type="button" onClick={() => setVisible((value) => !value)}
          aria-label={visible ? "Hide password" : "Show password"} aria-pressed={visible}>
          {visible
            ? <svg aria-hidden="true" viewBox="0 0 24 24"><path d="m3 3 18 18" /><path d="M10.6 10.6a2 2 0 0 0 2.8 2.8" /><path d="M9.9 5.1A10.8 10.8 0 0 1 12 4.9c5.1 0 8.7 4.6 9.7 7.1a11.8 11.8 0 0 1-3.2 4.2" /><path d="M6.2 6.2A11.8 11.8 0 0 0 2.3 12C3.3 14.5 6.9 19.1 12 19.1c1.1 0 2.1-.2 3-.5" /></svg>
            : <svg aria-hidden="true" viewBox="0 0 24 24"><path d="M2.3 12C3.3 9.5 6.9 4.9 12 4.9S20.7 9.5 21.7 12c-1 2.5-4.6 7.1-9.7 7.1S3.3 14.5 2.3 12Z" /><circle cx="12" cy="12" r="2.8" /></svg>}
        </button>
      </div>
      {error ? <p className={styles.error} role="alert">{error}</p> : null}
      <button className={styles.submit} type="submit" disabled={pending}>{pending ? "Signing in…" : "Sign in"}</button>
      <p className={styles.recoveryLink}><Link href="/admin/forgot-password">Forgot your Admin password?</Link></p>
    </form>
  );
}
