/**
 * The Admin Credentials callback is a browser-facing state-changing endpoint.
 * Its trusted origin must come from server configuration, never request headers.
 */
export function isTrustedAdminLoginOrigin(
  origin: string | null,
  environment: { AUTH_URL?: string; NEXT_PUBLIC_SITE_URL?: string } = {
    AUTH_URL: process.env.AUTH_URL,
    NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL,
  },
): boolean {
  if (!origin || origin === "null") return false;

  const configuredUrls = [environment.AUTH_URL, environment.NEXT_PUBLIC_SITE_URL].filter(
    (value): value is string => Boolean(value),
  );
  if (configuredUrls.length === 0) return false;

  const configuredOrigins: string[] = [];
  for (const value of configuredUrls) {
    let configured: URL;
    try {
      configured = new URL(value);
    } catch {
      return false;
    }
    if (!/^https?:$/.test(configured.protocol) || configured.username || configured.password) return false;
    configuredOrigins.push(configured.origin);
  }
  if (configuredOrigins.some((value) => value !== configuredOrigins[0])) return false;

  let candidate: URL;
  try {
    candidate = new URL(origin);
  } catch {
    return false;
  }
  if (!/^https?:$/.test(candidate.protocol) || candidate.origin !== origin || candidate.username || candidate.password ||
      candidate.pathname !== "/" || candidate.search || candidate.hash) {
    return false;
  }

  return candidate.origin === configuredOrigins[0];
}
