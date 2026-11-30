import { redirect } from "next/navigation";
import { connection } from "next/server";

import { auth } from "@/auth";
import { AdminLoginForm } from "./AdminLoginForm";
import styles from "./admin-login.module.css";

export const instant = false;

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<{ passwordReset?: string; passwordChanged?: string }> }) {
  await connection();
  const session = await auth();
  if (session?.user?.portal === "admin") redirect("/admin");
  const { passwordReset, passwordChanged } = await searchParams;
  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="admin-login-title">
        <p className={styles.brand}>ATHAR</p>
        <p className={styles.kicker}>ADMIN PLATFORM</p>
        <h1 id="admin-login-title">Admin sign in</h1>
        <p className={styles.intro}>Sign in to your administrator account.</p>
        {(passwordReset === "success" || passwordChanged === "success") && <p className={styles.status} role="status">Your password has been updated. Sign in with your new password.</p>}
        <AdminLoginForm />
      </section>
    </main>
  );
}
