import createNextIntlPlugin from "next-intl/plugin";

function extractEnvHostname(rawUrl) {
    if (!rawUrl) return null;
    try {
        const parsed = new URL(rawUrl);
        return {
            protocol: parsed.protocol.replace(":", ""),
            hostname: parsed.hostname,
        };
    } catch {
        return null;
    }
}

const dynamicPatterns = [
    extractEnvHostname(process.env.NEXT_PUBLIC_BE_URL),
    extractEnvHostname(process.env.BACKEND_URL),
    extractEnvHostname(process.env.NEXT_PUBLIC_SITE_URL),
].filter(Boolean);

/** @type {import('next').NextConfig} */
const nextConfig = {
    images: {
        unoptimized: true,
        remotePatterns: [
            {
                protocol: "https",
                hostname: "images.unsplash.com",
            },
            {
                protocol: "https",
                hostname: "**.supabase.co",
            },
            {
                protocol: "https",
                hostname: "api.qrserver.com",
            },
            {
                protocol: "http",
                hostname: "127.0.0.1",
            },
            {
                protocol: "http",
                hostname: "localhost",
            },
            ...dynamicPatterns,
        ],
    },
};

const withNextIntl = createNextIntlPlugin("./lib/i18n/request.ts");
export default withNextIntl(nextConfig);
