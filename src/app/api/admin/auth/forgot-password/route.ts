import { NextResponse } from "next/server";
import { GENERIC_ADMIN_RESET_MESSAGE, requestAdminPasswordReset } from "@/server/admin/admin-password-reset";

function getAllowedLocalOrigin(request: Request): string | null {
  if (!request.headers.get("content-type")?.toLowerCase().includes("application/json")) return null;
  const requestOrigin = request.headers.get("origin");
  try {
    const requestUrl = new URL(request.url);
    const origin = new URL(requestOrigin || "");
    const isLocalHttp = (url: URL) => url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname);
    if (!isLocalHttp(requestUrl) || !isLocalHttp(origin) || origin.origin !== requestUrl.origin) return null;
    return requestUrl.origin;
  } catch {
    return null;
  }
}

export async function POST(request: Request) {
  const localOrigin = getAllowedLocalOrigin(request);
  if (!localOrigin) {
    console.warn("ADMIN_PASSWORD_RESET_ORIGIN_REJECTED");
    return NextResponse.json({ error: "This local request could not be verified. Refresh the page and try again." }, { status: 400, headers: { "Cache-Control": "no-store" } });
  }
  try {
    const body: unknown = await request.json();
    const result = await requestAdminPasswordReset(body, localOrigin);
    if (result === "unavailable") {
      return NextResponse.json({ error: "We couldn’t send reset instructions right now. Please try again later." }, { status: 503, headers: { "Cache-Control": "no-store" } });
    }
    return NextResponse.json({ message: GENERIC_ADMIN_RESET_MESSAGE }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    console.error("ADMIN_PASSWORD_RESET_REQUEST_FAILED");
    return NextResponse.json({ error: "We couldn’t send reset instructions right now. Please try again later." }, { status: 503, headers: { "Cache-Control": "no-store" } });
  }
}
