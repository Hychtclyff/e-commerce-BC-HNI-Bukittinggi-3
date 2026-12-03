"use client";

import React, { useCallback, useEffect, useRef } from "react";
import { driver, type DriveStep, type Driver } from "driver.js";
import { useLocale } from "next-intl";
import { usePathname } from "@/lib/i18n/navigation";
import { HelpCircle } from "lucide-react";
import { TijarahButton } from "@/components/atom/tijarahButton";
import type { CustomerTourKey } from "@/config/customerTourSteps";
import { getCustomerTourSteps } from "@/config/customerTourSteps";

export interface UseTijarahTourOptions {
  tourKey: CustomerTourKey;
  autoStartOnFirstVisit?: boolean;
  steps?: DriveStep[];
}

const isElementVisible = (el: Element | null): boolean => {
  if (!el) return false;
  const htmlEl = el as HTMLElement;
  const style = window.getComputedStyle(htmlEl);
  if (style.display === "none" || style.visibility === "hidden") return false;
  return htmlEl.getClientRects().length > 0;
};

export function useTijarahTour({
  tourKey,
  autoStartOnFirstVisit = false,
  steps: customSteps,
}: UseTijarahTourOptions) {
  const locale = useLocale();
  const isEn = locale === "en";
  const driverRef = useRef<Driver | null>(null);

  const startTour = useCallback(() => {
    if (typeof window === "undefined") return;
    const rawSteps = customSteps || getCustomerTourSteps(tourKey, isEn);

    // Hanya tampilkan langkah yang elemen targetnya sedang terlihat di viewport/DOM
    const activeSteps = rawSteps.filter((step) => {
      if (!step.element) return true;
      if (typeof step.element === "string") {
        return isElementVisible(document.querySelector(step.element));
      }
      return true;
    });

    if (activeSteps.length === 0) return;

    if (driverRef.current) {
      driverRef.current.destroy();
    }

    const storageKey = `tijarah_tour_seen:${tourKey}`;
    const instance = driver({
      showProgress: true,
      animate: true,
      allowClose: true,
      overlayOpacity: 0.55,
      stagePadding: 6,
      stageRadius: 12,
      nextBtnText: isEn ? "Next →" : "Lanjut →",
      prevBtnText: isEn ? "← Back" : "← Kembali",
      doneBtnText: isEn ? "Done ✓" : "Selesai ✓",
      progressText: isEn ? "{{current}} of {{total}}" : "{{current}} dari {{total}}",
      steps: activeSteps,
      onDestroyed: () => {
        try {
          window.localStorage.setItem(storageKey, "1");
        } catch {
          // ignore storage quota errors
        }
      },
    });

    driverRef.current = instance;
    try {
      window.localStorage.setItem(storageKey, "1");
    } catch {
      // ignore storage quota errors
    }
    instance.drive();
  }, [tourKey, isEn, customSteps]);

  useEffect(() => {
    if (!autoStartOnFirstVisit || typeof window === "undefined") return;
    const storageKey = `tijarah_tour_seen:${tourKey}`;
    let alreadySeen = false;
    try {
      alreadySeen = window.localStorage.getItem(storageKey) === "1";
    } catch {
      alreadySeen = false;
    }
    if (alreadySeen) return;

    const timer = setTimeout(() => {
      startTour();
    }, 800);

    return () => clearTimeout(timer);
  }, [autoStartOnFirstVisit, tourKey, startTour]);

  useEffect(() => {
    return () => {
      if (driverRef.current) {
        driverRef.current.destroy();
      }
    };
  }, []);

  return { startTour };
}

export interface TijarahTourButtonProps {
  tourKey: CustomerTourKey;
  autoStartOnFirstVisit?: boolean;
  label?: string;
  className?: string;
}

export const TijarahTourButton: React.FC<TijarahTourButtonProps> = ({
  tourKey,
  autoStartOnFirstVisit = false,
  label,
  className = "",
}) => {
  const locale = useLocale();
  const isEn = locale === "en";
  const { startTour } = useTijarahTour({ tourKey, autoStartOnFirstVisit });

  return (
    <TijarahButton
      type="button"
      tijarahVariant="outline"
      size="sm"
      onClick={startTour}
      className={`text-xs h-8 px-2.5 font-semibold flex items-center gap-1.5 rounded-lg ${className}`}
    >
      <HelpCircle className="w-3.5 h-3.5 text-primary-sage shrink-0" />
      <span>{label || (isEn ? "Guide" : "Panduan")}</span>
    </TijarahButton>
  );
};

export const TOUR_AUTOSTART_KEYS = new Set<CustomerTourKey>([
  "shop",
  "checkout_shipping",
  "order_detail",
]);

export function resolveTourKeyFromPath(
  pathname: string,
  options?: { hasCartSheet?: boolean; hasCheckoutPayment?: boolean }
): CustomerTourKey | null {
  if (options?.hasCartSheet) return "cart_sheet";
  const clean = (pathname || "/").replace(/^\/(id|en)(?=\/|$)/, "") || "/";
  if (clean === "/") return "landing";
  if (clean.startsWith("/login")) return "login";
  if (clean.startsWith("/profile")) return "profile";
  if (clean.startsWith("/shop")) return "shop";
  if (clean.startsWith("/products/")) return "product_detail";
  if (clean.startsWith("/checkout")) {
    return options?.hasCheckoutPayment ? "checkout_payment" : "checkout_shipping";
  }
  if (clean.startsWith("/orders/")) return "order_detail";
  return null;
}

export function hasSeenTour(storage: Pick<Storage, "getItem"> | null | undefined, key: CustomerTourKey): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(`tijarah_tour_seen:${key}`) === "1";
  } catch {
    return false;
  }
}

export function markTourSeen(storage: Pick<Storage, "setItem"> | null | undefined, key: CustomerTourKey): void {
  if (!storage) return;
  try {
    storage.setItem(`tijarah_tour_seen:${key}`, "1");
  } catch {
    // ignore storage quota errors
  }
}

export const FloatingTourTrigger: React.FC = () => {
  const pathname = usePathname();
  const locale = useLocale();
  const isEn = locale === "en";
  const floatingDriverRef = useRef<Driver | null>(null);

  const resolveTourKey = useCallback((): CustomerTourKey | null => {
    const hasCartSheet =
      typeof document !== "undefined" && Boolean(document.querySelector('[data-tour="cart-sheet-panel"]'));
    const hasCheckoutPayment =
      typeof document !== "undefined" && Boolean(document.querySelector('[data-tour="checkout-payment-methods"]'));
    return resolveTourKeyFromPath(pathname || "/", { hasCartSheet, hasCheckoutPayment });
  }, [pathname]);

  const { startTour } = useTijarahTour({ tourKey: "landing" });

  const launchTourForKey = useCallback(
    (key: CustomerTourKey, fallbackToLanding = false) => {
      const steps = getCustomerTourSteps(key, isEn).filter((step) => {
        if (!step.element || typeof step.element !== "string") return true;
        return isElementVisible(document.querySelector(step.element));
      });
      if (steps.length === 0) {
        if (fallbackToLanding) startTour();
        return;
      }
      if (floatingDriverRef.current) {
        floatingDriverRef.current.destroy();
        floatingDriverRef.current = null;
      }
      const instance = driver({
        showProgress: true,
        animate: true,
        allowClose: true,
        overlayOpacity: 0.55,
        stagePadding: 6,
        stageRadius: 12,
        nextBtnText: isEn ? "Next →" : "Lanjut →",
        prevBtnText: isEn ? "← Back" : "← Kembali",
        doneBtnText: isEn ? "Done ✓" : "Selesai ✓",
        progressText: isEn ? "{{current}} of {{total}}" : "{{current}} dari {{total}}",
        steps,
        onDestroyed: () => {
          markTourSeen(typeof window !== "undefined" ? window.localStorage : null, key);
          floatingDriverRef.current = null;
        },
      });
      floatingDriverRef.current = instance;
      markTourSeen(typeof window !== "undefined" ? window.localStorage : null, key);
      instance.drive();
    },
    [isEn, startTour]
  );

  const handleOpenTour = () => {
    const key = resolveTourKey();
    if (!key) return;
    launchTourForKey(key, true);
  };

  const activeKey = resolveTourKey();

  // Bersihkan overlay tour aktif jika user berpindah halaman
  useEffect(() => {
    return () => {
      if (floatingDriverRef.current) {
        floatingDriverRef.current.destroy();
        floatingDriverRef.current = null;
      }
    };
  }, [pathname]);

  // FR-17: Auto-start 1x pada pengguna baru di halaman utama pemesanan & pelacakan
  useEffect(() => {
    if (!activeKey || !TOUR_AUTOSTART_KEYS.has(activeKey) || typeof window === "undefined") return;
    if (hasSeenTour(window.localStorage, activeKey)) return;

    const timer = setTimeout(() => {
      launchTourForKey(activeKey, false);
    }, 900);

    return () => clearTimeout(timer);
  }, [activeKey, launchTourForKey]);

  if (!activeKey) return null;

  const hasDevBugDock =
    process.env.NODE_ENV === "development" ||
    process.env.NEXT_PUBLIC_ENABLE_DEV_QA === "true";

  return (
    <div
      className={`fixed right-5 z-[9989] flex items-center print:hidden ${
        hasDevBugDock ? "bottom-[4.25rem]" : "bottom-5"
      }`}
    >
      <button
        type="button"
        onClick={handleOpenTour}
        aria-label={isEn ? "Open Interactive Guide" : "Buka Panduan Interaktif"}
        className="flex items-center gap-2 px-3.5 py-2.5 rounded-full bg-surface border border-border-subtle shadow-lg hover:shadow-xl hover:border-primary-sage text-xs font-bold text-text-primary transition-all cursor-pointer"
      >
        <HelpCircle className="w-4 h-4 text-primary-sage shrink-0" />
        <span>{isEn ? "Guide" : "Panduan"}</span>
      </button>
    </div>
  );
};
