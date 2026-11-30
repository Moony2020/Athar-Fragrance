import { Suspense } from "react";
import Link from "next/link";
import { AdminResetPasswordForm } from "@/components/admin/AdminResetPasswordForm";
import styles from "../login/admin-login.module.css";

export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default function AdminResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="admin-reset-title">
        <p className={styles.brand}>ATHAR</p>
        <p className={styles.kicker}>ADMIN PLATFORM</p>
        <h1 id="admin-reset-title" className={styles.resetTitle}>Choose a new password</h1>
        <p className={styles.intro}>Use at least 12 characters and include at least one letter.</p>
        <Suspense fallback={<p className={styles.status} role="status">Loading reset form…</p>}>
          <ResetContent searchParams={searchParams} />
        </Suspense>
        <p className={styles.status}><Link className={styles.backLink} href="/admin/login">Return to Admin sign in</Link></p>
      </section>
    </main>
  );
}

async function ResetContent({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return <AdminResetPasswordForm token={typeof token === "string" ? token : ""} />;
}
