import Link from "next/link";
import { AdminForgotPasswordForm } from "@/components/admin/AdminForgotPasswordForm";
import styles from "../login/admin-login.module.css";

export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default function AdminForgotPasswordPage() {
  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="admin-forgot-title">
        <p className={styles.brand}>ATHAR</p>
        <p className={styles.kicker}>ADMIN PLATFORM</p>
        <h1 id="admin-forgot-title" className={styles.singleLineTitle}>Forgot password?</h1>
        <p className={styles.intro}>Enter your Admin email and we’ll send reset instructions if an eligible account exists.</p>
        <AdminForgotPasswordForm />
        <p className={styles.status}><Link className={styles.backLink} href="/admin/login">Return to Admin sign in</Link></p>
      </section>
    </main>
  );
}
