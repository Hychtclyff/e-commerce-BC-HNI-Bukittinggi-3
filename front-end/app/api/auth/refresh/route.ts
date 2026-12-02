import { NextResponse, type NextRequest } from "next/server";
import { getBackendApiBaseUrl } from "@/lib/api/baseUrl";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json().catch(() => ({}))) as { refreshToken?: string };
    const cookieRefresh = request.cookies.get("refresh_token")?.value;
    const refreshToken = cookieRefresh || body.refreshToken;

    if (!refreshToken) {
      return NextResponse.json({ message: "Refresh token tidak tersedia." }, { status: 401 });
    }

    const beRes = await fetch(`${getBackendApiBaseUrl()}/auth/refresh`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ refreshToken }),
    });

    const data = await beRes.json().catch(() => ({}));
    if (!beRes.ok) {
      return NextResponse.json(data, { status: beRes.status });
    }

    const payload = data?.data ?? data;
    const nextAccessToken = payload?.appToken || payload?.token || payload?.accessToken;
    const nextRefreshToken = payload?.refreshToken || refreshToken;

    const res = NextResponse.json({ accessToken: nextAccessToken });
    const isProd = process.env.NODE_ENV === "production";

    if (nextAccessToken) {
      res.cookies.set("access_token", nextAccessToken, {
        httpOnly: false,
        sameSite: "lax",
        secure: isProd,
        path: "/",
        maxAge: 60 * 60 * 24,
      });
    }
    if (nextRefreshToken) {
      res.cookies.set("refresh_token", nextRefreshToken, {
        httpOnly: true,
        sameSite: "lax",
        secure: isProd,
        path: "/",
        maxAge: 60 * 60 * 24 * 7,
      });
    }

    return res;
  } catch {
    return NextResponse.json({ message: "Gagal menyegarkan sesi." }, { status: 500 });
  }
}
