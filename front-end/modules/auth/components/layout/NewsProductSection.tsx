"use client";

import React, { useState, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Link } from "@/lib/i18n/navigation";
import { newsProductsData } from "./data/newsProducts";
import { TijarahCard } from "@/components/atom/tijarahCard";
import { TijarahBadge } from "@/components/atom/tijarahBadge";
import { TijarahButton } from "@/components/atom/tijarahButton";
import apiClient from "@/lib/axios/client";
import { formatCurrency } from "@/utils/formatters";

interface DynamicShowcaseSlide {
    id: string;
    title: string;
    description: string;
    image: string;
    badgeLabel: string;
    badgeVariant: "primary" | "secondary" | "success" | "warning" | "danger";
    price?: string;
    promoCode?: string;
    link?: string;
}

export const NewsProductSection: React.FC = () => {
    const t = useTranslations("NewsProduct");
    const [currentIndex, setCurrentIndex] = useState(0);
    const [isPaused, setIsPaused] = useState(false);
    const [copiedCode, setCopiedCode] = useState<string | null>(null);
    const [liveSlides, setLiveSlides] = useState<DynamicShowcaseSlide[]>([]);
    const timerRef = useRef<NodeJS.Timeout | null>(null);

    useEffect(() => {
        let mounted = true;
        apiClient
            .get("/products", {
                params: { limit: 4, sort: "newest" },
                skipAuthRedirect: true,
                skipGlobalToast: true,
            } as any)
            .then((res) => {
                if (!mounted) return;
                const rows = res.data?.data?.products || res.data?.data || [];
                if (Array.isArray(rows) && rows.length > 0) {
                    const mapped: DynamicShowcaseSlide[] = rows
                        .filter((p: any) => p && (p.name || p.productName))
                        .slice(0, 4)
                        .map((p: any, idx: number) => {
                            const priceVal = Number(p.consumerPrice ?? p.price ?? 0);
                            const img =
                                p.imageUrl ||
                                p.thumbnail ||
                                (Array.isArray(p.images) ? p.images[0] : null) ||
                                "/images/bc3-storefront.jpg";
                            return {
                                id: String(p.id || idx),
                                title: String(p.name || p.productName),
                                description:
                                    String(p.description || "").trim() ||
                                    t("product1Desc"),
                                image: img,
                                badgeLabel: p.isPromo || idx === 1 ? t("promoBadge") : t("newProductBadge"),
                                badgeVariant: p.isPromo || idx === 1 ? "warning" : "success",
                                price: priceVal > 0 ? formatCurrency(priceVal) : undefined,
                                promoCode: p.promoCode || undefined,
                                link: p.slug ? `/shop/${p.slug}` : p.id ? `/shop/${p.id}` : "/shop",
                            };
                        });
                    if (mapped.length > 0) {
                        setLiveSlides(mapped);
                        setCurrentIndex(0);
                    }
                }
            })
            .catch(() => {
                // Keep static fallback slides
            });

        return () => {
            mounted = false;
        };
    }, [t]);

    const slides: DynamicShowcaseSlide[] =
        liveSlides.length > 0
            ? liveSlides
            : newsProductsData.map((item) => ({
                  id: item.id,
                  title: t(item.titleKey),
                  description: t(item.descriptionKey),
                  image: item.image,
                  badgeLabel: t(item.badgeKey),
                  badgeVariant: item.badgeVariant,
                  price: item.price,
                  promoCode: item.promoCode,
                  link: item.link || "/shop",
              }));

    const totalItems = slides.length;
    const safeIndex = currentIndex % totalItems;

    const nextSlide = () => {
        setCurrentIndex((prev) => (prev + 1) % totalItems);
    };

    const prevSlide = () => {
        setCurrentIndex((prev) => (prev - 1 + totalItems) % totalItems);
    };

    useEffect(() => {
        if (!isPaused && totalItems > 1) {
            timerRef.current = setInterval(() => {
                setCurrentIndex((prev) => (prev + 1) % totalItems);
            }, 4000);
        }
        return () => {
            if (timerRef.current) clearInterval(timerRef.current);
        };
    }, [isPaused, totalItems]);

    const handleCopyCode = (code: string) => {
        if (navigator.clipboard) {
            navigator.clipboard.writeText(code);
            setCopiedCode(code);
            setTimeout(() => setCopiedCode(null), 2000);
        }
    };

    const currentItem = slides[safeIndex];

    return (
        <div
            className="w-full select-none"
            onMouseEnter={() => setIsPaused(true)}
            onMouseLeave={() => setIsPaused(false)}
        >
            <TijarahCard
                tijarahVariant="elevated"
                className="relative overflow-hidden border border-border-subtle bg-surface/90 backdrop-blur-md shadow-xl transition-all duration-300 hover:shadow-2xl"
            >
                <div className="absolute -top-16 -right-16 w-36 h-36 rounded-full bg-accent-gold/10 blur-2xl pointer-events-none" />
                <div className="absolute -bottom-16 -left-16 w-36 h-36 rounded-full bg-primary-sage/10 blur-2xl pointer-events-none" />

                <TijarahCard.Header className="relative p-4 border-b border-border-subtle/50 flex flex-row items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 pr-20">
                        <span className="text-xl shrink-0">🎁</span>
                        <div>
                            <h2 className="text-sm font-bold text-text-primary">
                                {t("sectionTitle")}
                            </h2>
                            <p className="text-xs text-text-muted mt-0.5">
                                {t("sectionSubtitle")}
                            </p>
                        </div>
                    </div>

                    <div className="shrink-0 absolute top-4 right-4">
                        <TijarahBadge tijarahVariant={currentItem.badgeVariant}>
                            {currentItem.badgeLabel}
                        </TijarahBadge>
                    </div>
                </TijarahCard.Header>

                <TijarahCard.Body className="py-4">
                    <div className="flex flex-col sm:flex-row gap-4 items-center sm:items-start">
                        <div className="relative w-full sm:w-28 h-28 rounded-xl overflow-hidden shrink-0 bg-neutral-100 dark:bg-neutral-800 border border-border-subtle">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                                src={currentItem.image || "/images/bc3-storefront.jpg"}
                                alt={currentItem.title}
                                className="w-full h-full object-cover transition-transform duration-500 hover:scale-105"
                            />
                            {currentItem.price && (
                                <div className="absolute bottom-1.5 left-1.5 bg-neutral-900/80 backdrop-blur-md text-white px-2 py-0.5 rounded-md text-[10px] font-semibold">
                                    {currentItem.price}
                                </div>
                            )}
                        </div>

                        <div className="flex flex-col justify-between flex-1 w-full min-w-0 gap-2 text-left">
                            <div>
                                <h3 className="text-sm font-bold text-text-primary leading-snug line-clamp-1">
                                    {currentItem.title}
                                </h3>
                                <p className="text-xs text-text-muted mt-1 line-clamp-2 leading-relaxed">
                                    {currentItem.description}
                                </p>
                            </div>

                            <div className="flex items-center gap-2 mt-1 flex-wrap">
                                {currentItem.promoCode && (
                                    <>
                                        <div className="px-2.5 py-1 bg-surface border border-dashed border-border-subtle rounded-lg text-xs font-mono font-bold text-primary-sage">
                                            {currentItem.promoCode}
                                        </div>
                                        <TijarahButton
                                            tijarahVariant="ghost"
                                            size="sm"
                                            onClick={() => handleCopyCode(currentItem.promoCode!)}
                                            className="text-xs py-1 px-2.5 h-7"
                                        >
                                            {copiedCode === currentItem.promoCode ? t("codeCopied") : t("copyCodeBtn")}
                                        </TijarahButton>
                                    </>
                                )}
                                {currentItem.link && (
                                    <Link
                                        href={currentItem.link}
                                        className="text-xs font-semibold text-primary-sage hover:underline"
                                    >
                                        Lihat Produk →
                                    </Link>
                                )}
                            </div>
                        </div>
                    </div>
                </TijarahCard.Body>

                <TijarahCard.Footer className="pt-2 pb-3 border-t border-border-subtle/50 flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                        {slides.map((_, idx) => (
                            <button
                                key={idx}
                                onClick={() => setCurrentIndex(idx)}
                                className={`h-1.5 rounded-full transition-all duration-300 cursor-pointer ${
                                    idx === safeIndex
                                        ? "w-5 bg-primary-sage"
                                        : "w-1.5 bg-neutral-300 dark:bg-neutral-700 hover:bg-neutral-400"
                                }`}
                                aria-label={`Go to slide ${idx + 1}`}
                            />
                        ))}
                    </div>

                    <div className="flex items-center gap-1">
                        <button
                            onClick={prevSlide}
                            className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-text-muted hover:text-text-primary transition-colors cursor-pointer"
                            aria-label="Previous Slide"
                        >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
                            </svg>
                        </button>
                        <button
                            onClick={nextSlide}
                            className="p-1.5 rounded-lg hover:bg-neutral-100 dark:hover:bg-neutral-800 text-text-muted hover:text-text-primary transition-colors cursor-pointer"
                            aria-label="Next Slide"
                        >
                            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                            </svg>
                        </button>
                    </div>
                </TijarahCard.Footer>
            </TijarahCard>
        </div>
    );
};

export const NewsProduct = NewsProductSection;
export default NewsProductSection;
