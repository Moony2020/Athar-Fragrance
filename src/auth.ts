import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";

import { authorizeCredentials } from "@/server/auth/credentials";
import { mergeGuestCommerceForUser } from "@/server/commerce/reconciliation";
import { readGuestCartId } from "@/server/commerce/guest-cookie";
import { readGuestWishlistId } from "@/server/commerce/guest-wishlist-cookie";
import { MongoCredentialRepository } from "@/server/identity/credential-repository";
import { MongoUserRepository } from "@/server/identity/user-repository";
import { authorizeAdminLogin } from "@/server/admin/admin-login-service";
import { MongoAdminSessionStore } from "@/server/admin/admin-session-store";

export const { handlers, signIn, signOut, auth } = NextAuth({
  trustHost: true,
  session: { strategy: "jwt" },
  providers: [Credentials({
    id: "credentials",
    name: "Email and password",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials) {
      const email = typeof credentials?.email === "string" ? credentials.email : "";
      const password = typeof credentials?.password === "string" ? credentials.password : "";
      if (!email || !password) return null;
      return authorizeCredentials(email, password);
    },
  }), Credentials({
    id: "admin-credentials",
    name: "Admin email and password",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    async authorize(credentials, request) {
      const email = typeof credentials?.email === "string" ? credentials.email : "";
      const password = typeof credentials?.password === "string" ? credentials.password : "";
      if (!email || !password) return null;
      return authorizeAdminLogin(email, password, request);
    },
  })],
  callbacks: {
    async signIn({ user }) {
      if (!user?.id) return false;
      if (user.portal === "admin") return Boolean(user.adminSessionId);
      if (user.portal !== "customer") return false;
      try {
        await mergeGuestCommerceForUser(user.id, { cartId: await readGuestCartId(), wishlistId: await readGuestWishlistId() });
        return true;
      } catch {
        return false;
      }
    },
    async jwt({ token, user }) {
      if (user?.id) {
        token.sub = user.id;
        token.securityVersion = typeof user.securityVersion === "number" ? user.securityVersion : 0;
        token.portal = user.portal;
        token.adminSessionId = user.portal === "admin" ? user.adminSessionId : undefined;
      }
      if (token.sub) {
        const securityVersion = typeof token.securityVersion === "number" ? token.securityVersion : 0;
        const [credentialCurrent, persistedUser] = await Promise.all([
          new MongoCredentialRepository().isSessionCurrent(token.sub, securityVersion),
          new MongoUserRepository().findByUserId(token.sub),
        ]);
        // Existing Customer JWTs predate portal tagging; preserve only verified Customer sessions.
        if (!token.portal && persistedUser?.role === "customer") token.portal = "customer";
        const roleCurrent = persistedUser?.role === token.portal;
        const adminCurrent = token.portal !== "admin" || Boolean(token.adminSessionId &&
          await new MongoAdminSessionStore().isCurrent({ sessionId: token.adminSessionId, userId: token.sub, securityVersion }));
        const current = credentialCurrent && roleCurrent && adminCurrent;
        if (!current) {
          delete token.sub;
          delete token.securityVersion;
          delete token.portal;
          delete token.adminSessionId;
          token.invalidated = true;
        }
      }
      return token;
    },
    session({ session, token }) {
      if (session.user && token.sub && token.invalidated !== true) {
        session.user.id = token.sub;
        session.user.portal = token.portal;
        if (token.portal === "admin") {
          session.adminSessionId = token.adminSessionId;
          session.securityVersion = token.securityVersion;
        }
      }
      return session;
    },
  },
});
