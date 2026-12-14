// app/sitemap.ts — serve di /sitemap.xml (HARUS di app/ root, bukan di [lang]/)
import { MetadataRoute } from "next";
import { getSiteUrl, getBackendApiBaseUrl } from "@/lib/api/baseUrl";
import { initialShopProducts } from "@/modules/shop/api/shop.api";

const baseUrl = getSiteUrl();
const locales = ["id", "en"] as const;

async function fetchActiveProductIds(): Promise<string[]> {
    try {
        const beUrl = getBackendApiBaseUrl();
        const res = await fetch(`${beUrl}/products?limit=200`, {
            next: { revalidate: 3600 },
        });
        if (res.ok) {
            const json = await res.json();
            const items = Array.isArray(json?.data)
                ? json.data
                : Array.isArray(json?.data?.items)
                    ? json.data.items
                    : Array.isArray(json)
                        ? json
                        : [];
            const ids = items
                .filter((p: any) => p?.id && p?.isActive !== false)
                .map((p: any) => String(p.id));
            if (ids.length > 0) return ids;
        }
    } catch {
        // Fallback ke katalog lokal saat build offline
    }
    return initialShopProducts.map((p) => String(p.id));
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
    // ── Rute statis publik per locale ──────────────────────────────────────
    const staticPaths: Array<{
        path: string;
        priority: number;
        changeFrequency: MetadataRoute.Sitemap[number]["changeFrequency"];
    }> = [
        { path: "",         priority: 1.0,  changeFrequency: "daily" },
        { path: "/about",   priority: 0.8,  changeFrequency: "monthly" },
        { path: "/products",priority: 0.9,  changeFrequency: "daily" },
        { path: "/shop",    priority: 0.85, changeFrequency: "daily" },
        { path: "/news",    priority: 0.8,  changeFrequency: "weekly" },
        { path: "/contact", priority: 0.7,  changeFrequency: "monthly" },
        { path: "/faq",     priority: 0.6,  changeFrequency: "monthly" },
    ];

    const staticRoutes: MetadataRoute.Sitemap = locales.flatMap((locale) =>
        staticPaths.map(({ path, priority, changeFrequency }) => ({
            url: `${baseUrl}/${locale}${path}`,
            lastModified: new Date(),
            changeFrequency,
            priority,
            alternates: {
                languages: {
                    id: `${baseUrl}/id${path}`,
                    en: `${baseUrl}/en${path}`,
                },
            },
        }))
    );

    // ── Produk aktif dari backend (fallback ke katalog lokal jika offline) ──
    const productIds = await fetchActiveProductIds();
    const productRoutes: MetadataRoute.Sitemap = locales.flatMap((locale) =>
        productIds.map((id) => ({
            url: `${baseUrl}/${locale}/products/${encodeURIComponent(id)}`,
            lastModified: new Date(),
            changeFrequency: "weekly" as const,
            priority: 0.7,
            alternates: {
                languages: {
                    id: `${baseUrl}/id/products/${encodeURIComponent(id)}`,
                    en: `${baseUrl}/en/products/${encodeURIComponent(id)}`,
                },
            },
        }))
    );

    return [...staticRoutes, ...productRoutes];
}
