/** A known Admin or untagged authenticated session must never fall back to Guest commerce. */
export function customerCommerceUserId(session: { user?: { id?: string; portal?: "customer" | "admin" } } | null): string | null {
  if (session?.user?.portal === "admin") throw new Error("Admin sessions cannot access customer commerce.");
  if (session?.user?.id && session.user.portal === "customer") return session.user.id;
  if (session?.user?.id) throw new Error("Unrecognized customer session.");
  return null;
}
