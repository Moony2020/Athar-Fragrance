import "server-only";

import { auth } from "@/auth";
import { readGuestCartId } from "@/server/commerce/guest-cookie";
import { readGuestWishlistId } from "@/server/commerce/guest-wishlist-cookie";
import { customerCommerceUserId } from "@/server/commerce/customer-session-boundary";

export async function readCurrentCommerceOwner() {
  const session = await auth();
  const userId = customerCommerceUserId(session);
  if (userId) return { ownerType: "user" as const, ownerId: userId, cartId: null, wishlistId: null };
  return { ownerType: "guest" as const, ownerId: null, cartId: await readGuestCartId(), wishlistId: await readGuestWishlistId() };
}
