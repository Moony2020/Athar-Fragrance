import { redirect } from "next/navigation";
import { connection } from "next/server";

import { auth } from "@/auth";
import { AdminLoginForm } from "./AdminLoginForm";
import styles from "./admin-login.module.css";

export const instant = false;

export default async function AdminLoginPage() {
  await connection();
  const session = await auth();
  if (session?.user?.portal === "admin") redirect("/admin");
  return (
    <main className={styles.page}>
      <section className={styles.card} aria-labelledby="admin-login-title">
        <p className={styles.brand}>ATHAR</p>
        <p className={styles.kicker}>ADMIN PLATFORM</p>
        <h1 id="admin-login-title">Admin sign in</h1>
        <p className={styles.intro}>Sign in to your administrator account.</p>
        <AdminLoginForm />
        <p className={styles.note}>Administrator password recovery is not available yet.</p>
      </section>
    </main>
  );
}
