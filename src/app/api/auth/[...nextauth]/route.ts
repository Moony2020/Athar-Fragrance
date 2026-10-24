import { handlers } from "@/auth";
import { isTrustedAdminLoginOrigin } from "@/server/auth/admin-login-origin";
import type { NextRequest } from "next/server";

function isAdminCredentialsCallbackPath(pathname: string): boolean {
  const segments = pathname.split("/").filter(Boolean);
  return segments.length === 4 &&
    segments[0] === "api" &&
    segments[1] === "auth" &&
    segments[2] === "callback" &&
    segments[3] === "admin-credentials";
}

export const GET = handlers.GET;

export async function POST(request: NextRequest): Promise<Response> {
  if (isAdminCredentialsCallbackPath(new URL(request.url).pathname) &&
      !isTrustedAdminLoginOrigin(request.headers.get("origin"))) {
    return new Response("Forbidden", {
      status: 403,
      headers: { "Cache-Control": "no-store" },
    });
  }

  // Keep Auth.js' existing double-submit CSRF validation in the callback handler.
  return handlers.POST(request);
}
