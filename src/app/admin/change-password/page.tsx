import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";

import { resolveCurrentAdminAuthorization } from "@/server/admin/current-authorization";
import { AdminChangePasswordForm } from "@/components/admin/AdminChangePasswordForm";
import styles from "../login/admin-login.module.css";

export const instant = false;
export const metadata = { robots: { index: false, follow: false }, referrer: "no-referrer" as const };

export default async function AdminChangePasswordPage() {
  await connection();
  if (process.env.NODE_ENV !== "development") notFound();
  const authorization = await resolveCurrentAdminAuthorization();
  if (authorization.kind !== "authorized") redirect("/admin/login");

  return <main className={styles.page}>
    <section className={styles.card} aria-labelledby="admin-change-password-title">
      <p className={styles.brand}>ATHAR</p>
      <p className={styles.kicker}>ADMIN PLATFORM</p>
      <h1 id="admin-change-password-title" className={styles.singleLineTitle}>Change password</h1>
      <p className={styles.intro}>Verify your current password and choose a new one. You’ll need to sign in again after it changes.</p>
      <AdminChangePasswordForm />
      <p className={styles.status}><Link className={styles.backLink} href="/admin">Return to Admin dashboard</Link></p>
    </section>
  </main>;
}
