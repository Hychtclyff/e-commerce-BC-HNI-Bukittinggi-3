// proxy.ts — Next.js 16 (menggantikan middleware.ts)
import createIntlMiddleware from "next-intl/middleware";
import { NextResponse, type NextRequest } from "next/server";

const locales = ["id", "en"] as const;

const intlMiddleware = createIntlMiddleware({
    locales,
    defaultLocale: "id",
    localePrefix: "always",
    localeDetection: false,
});

export function extractLocaleAndPath(pathname: string): { locale: string; strippedPath: string } {
    const match = /^\/(id|en)(\/.*|$)/.exec(pathname);
    if (match) {
        return {
            locale: match[1],
            strippedPath: match[2] || "/",
        };
    }
    return {
        locale: "id",
        strippedPath: pathname || "/",
    };
}

export function isProtectedStoreOrAdminPath(strippedPath: string): boolean {
    return (
        strippedPath === "/store" ||
        strippedPath.startsWith("/store/") ||
        strippedPath === "/admin" ||
        strippedPath.startsWith("/admin/")
    );
}

// Next.js 16: default export dengan nama fungsi "proxy"
export default async function proxy(request: NextRequest) {
    const { pathname, search } = request.nextUrl;
    const { locale, strippedPath } = extractLocaleAndPath(pathname);

    if (isProtectedStoreOrAdminPath(strippedPath)) {
        const accessToken = request.cookies.get("access_token")?.value;
        const refreshToken = request.cookies.get("refresh_token")?.value;

        if (!accessToken && !refreshToken) {
            const loginUrl = new URL(`/${locale}/login`, request.url);
            loginUrl.searchParams.set("next", `${pathname}${search || ""}`);
            return NextResponse.redirect(loginUrl);
        }
    }

    return intlMiddleware(request);
}

export const config = {
    matcher: [
        // Cocokkan semua path kecuali static files, API, dan favicon
        "/((?!api|_next/static|_next/image|favicon.ico|.*\\..*).*)",
    ],
};
