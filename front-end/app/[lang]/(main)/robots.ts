// app/robots.ts
import { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/api/baseUrl";

export default function robots(): MetadataRoute.Robots {
    const baseUrl = getSiteUrl();
    return {
        rules: {
            userAgent: "*",
            allow: "/",
            disallow: ["/api/", "/admin/"], // Halaman yang tidak ingin diindeks
        },
        sitemap: `${baseUrl}/sitemap.xml`,
    };
}