/**
 * Resolves the canonical public site URL strictly from environment variables.
 */
export function getSiteUrl(): string {
  const raw =
    process.env.NEXT_PUBLIC_SITE_URL ||
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : "http://localhost:3000");
  return raw.trim().replace(/\/+$/, "");
}

/**
 * Checks whether Google OAuth UI is enabled via environment configuration.
 * Defaults to false in local development (since dev Google Client Service is removed),
 * and true in production unless explicitly set to "false".
 */
export function isGoogleAuthEnabled(): boolean {
  const flag = process.env.NEXT_PUBLIC_ENABLE_GOOGLE_AUTH;
  if (flag !== undefined && flag !== "") {
    return flag.toLowerCase() === "true";
  }
  return process.env.NODE_ENV === "production";
}

/**
 * Resolves the Tijarah Backend API base URL (`/api/v1`) from environment variables
 * (`BACKEND_URL`, `NEXT_PUBLIC_BE_URL`, or `NEXT_PUBLIC_API_URL`).
 */
export function getBackendApiBaseUrl(): string {
  // 1. Server-side (SSR / Route Handlers / Server Components)
  if (typeof window === "undefined") {
    const boundBackendUrl = process.env.BACKEND_URL;
    if (boundBackendUrl) {
      return new URL("/api/v1", boundBackendUrl).toString().replace(/\/$/, "");
    }

    const explicitServerUrl =
      process.env.NEXT_PUBLIC_BE_URL || process.env.NEXT_PUBLIC_API_URL;
    if (explicitServerUrl) {
      return explicitServerUrl.replace(/\/$/, "");
    }

    return "http://localhost:5000/api/v1";
  }

  // 2. Client-side (Browser)
  const explicitClientUrl =
    process.env.NEXT_PUBLIC_BE_URL || process.env.NEXT_PUBLIC_API_URL;
  if (explicitClientUrl) {
    return explicitClientUrl.replace(/\/$/, "");
  }

  return "/api/v1";
}
