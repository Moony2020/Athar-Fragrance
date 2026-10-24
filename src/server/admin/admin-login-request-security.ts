import "server-only";

/** Production IP provenance is not approved. Never use caller-supplied forwarding headers. */
export function resolveAdminLoginClientIp(request: Request, environment: NodeJS.ProcessEnv = process.env): string | null {
  if (environment.NODE_ENV !== "development") return null;
  try {
    const hostname = new URL(request.url).hostname;
    return hostname === "localhost" || hostname === "127.0.0.1" || hostname === "[::1]"
      ? "local-development-loopback" : null;
  } catch { return null; }
}
