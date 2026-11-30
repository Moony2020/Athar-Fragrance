import { NextResponse } from "next/server";
import { resetAdminPasswordLocally } from "@/server/admin/admin-password-reset";

function isSameOriginJson(request: Request): boolean {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return false;
  const origin = request.headers.get("origin");
  try {
    const requestUrl = new URL(request.url);
    const originUrl = new URL(origin || "");
    const isLocalHttp = (url: URL) => url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
    return isLocalHttp(requestUrl) && isLocalHttp(originUrl) && originUrl.origin === requestUrl.origin;
  } catch {
    return false;
  }
}

export async function POST(request: Request) {
  if (!isSameOriginJson(request)) {
    return NextResponse.json({ error: "This reset link is invalid or expired." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const body: unknown = await request.json();
    const succeeded = await resetAdminPasswordLocally(body);
    return succeeded
      ? NextResponse.json({ message: "Admin password updated. Sign in with your new password." }, { headers: { "Cache-Control": "no-store" } })
      : NextResponse.json({ error: "This reset link is invalid or expired." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Password reset is temporarily unavailable. Please try again later." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
