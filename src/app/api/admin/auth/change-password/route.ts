import { NextResponse } from "next/server";

import { resolveCurrentAdminAuthorization } from "@/server/admin/current-authorization";
import { changeAdminPasswordLocally } from "@/server/admin/admin-change-password";

function isSameLocalOriginJson(request: Request): boolean {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return false;
  try {
    const requestUrl = new URL(request.url);
    const originUrl = new URL(request.headers.get("origin") || "");
    const isLocalHttp = (url: URL) => url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
    return isLocalHttp(requestUrl) && isLocalHttp(originUrl) && requestUrl.origin === originUrl.origin;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  if (process.env.NODE_ENV !== "development") return new Response(null, { status: 404, headers });
  if (!isSameLocalOriginJson(request)) {
    return NextResponse.json({ error: "This request is not available." }, { status: 400, headers });
  }

  const authorization = await resolveCurrentAdminAuthorization();
  if (authorization.kind === "unauthenticated") return NextResponse.json({ error: "Sign in again to change your password." }, { status: 401, headers });
  if (authorization.kind === "forbidden") return NextResponse.json({ error: "This request is not available." }, { status: 403, headers });

  try {
    const result = await changeAdminPasswordLocally(authorization.userId, await request.json());
    if (result === "changed") return NextResponse.json({ message: "Password updated. Sign in again with your new password." }, { headers });
    if (result === "invalid") return NextResponse.json({ error: "The current password is incorrect or the request is invalid." }, { status: 400, headers });
    return NextResponse.json({ error: "Password change is temporarily unavailable." }, { status: 503, headers });
  } catch {
    return NextResponse.json({ error: "Password change is temporarily unavailable." }, { status: 503, headers });
  }
}
