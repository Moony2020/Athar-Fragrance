import "next-auth";
import "next-auth/jwt";

declare module "next-auth/jwt" {
  interface JWT {
    securityVersion?: number;
    invalidated?: boolean;
    portal?: "customer" | "admin";
    adminSessionId?: string;
  }
}

declare module "next-auth" {
  interface User {
    securityVersion?: number;
    portal?: "customer" | "admin";
    adminSessionId?: string;
  }
  interface Session {
    user: {
      id: string;
      portal?: "customer" | "admin";
    } & Session["user"];
    adminSessionId?: string;
    securityVersion?: number;
  }
}
