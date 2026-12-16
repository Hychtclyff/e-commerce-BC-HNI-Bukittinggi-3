"use client";

import React, { useEffect, useState } from "react";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { TijarahBadge } from "@/components/atom/tijarahBadge";
import { LanguageSwitch } from "@/components/language-switch";
import { ThemeSwitch } from "@/components/theme-switch";
import { StoreMetrics, StoreTabType } from "../../types/store.types";
import { RefreshCw, ShoppingBag, Clock, ShieldCheck, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

interface StoreHeaderProps {
  activeTab?: StoreTabType;
  metrics: StoreMetrics;
  isRefreshing: boolean;
  onRefreshAll: () => void;
  isSidebarCollapsed?: boolean;
  onToggleSidebar?: () => void;
}

export const StoreHeader: React.FC<StoreHeaderProps> = ({
  activeTab = "overview",
  metrics,
  isRefreshing,
  onRefreshAll,
  isSidebarCollapsed = false,
  onToggleSidebar,
}) => {
  const t = useTranslations("storeErp.header");
  const tSidebar = useTranslations("storeErp.sidebar");
  const locale = useLocale();
  const isEn = locale === "en";
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  const TAB_LABEL_KEYS: Partial<Record<StoreTabType, string>> = {
    overview: "overview",
    inventory: "inventory",
    hsis: "hsisIntegrationTask",
    orders: "orders",
    credit: "credit",
    vouchers: "vouchers",
    templates: "templates",
    devices: "devices",
    agents: "agents",
    restock: "restock",
    deliveryMethod: "deliveryMethod",
    esignature: "esignature",
    productKnowledge: "productKnowledge",
    news: "news",
    reports: "reports",
  };

  const TAB_DIRECT_LABELS: Partial<Record<StoreTabType, string>> = {
    contacts: isEn ? "Contact Management" : "Manajemen Kontak",
    media: isEn ? "Media & PDFs" : "Media & Dokumen PDF",
    returns: isEn ? "Order Returns" : "Retur & Komplain",
    auditLogs: isEn ? "Audit Logs" : "Log Audit",
    settings: isEn ? "Store Settings" : "Pengaturan Toko",
  };

  const activeTitle = TAB_DIRECT_LABELS[activeTab]
    ? TAB_DIRECT_LABELS[activeTab]
    : TAB_LABEL_KEYS[activeTab]
      ? tSidebar(TAB_LABEL_KEYS[activeTab] as any)
      : "TIJARAH STORE ERP";

  const formattedClock = now
    ? now.toLocaleTimeString(isEn ? "en-GB" : "id-ID", {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      })
    : "--:--:--";
  const formattedDate = now
    ? now.toLocaleDateString(isEn ? "en-US" : "id-ID", {
        weekday: "short",
        day: "2-digit",
        month: "short",
      })
    : "";

  return (
    <header className="w-full bg-surface/95 backdrop-blur-md border-b border-border-subtle sticky top-0 z-30 px-3 sm:px-5 h-14 flex items-center justify-between gap-2 sm:gap-3">
      {/* Kiri: Trigger Collapse Sidebar + Judul Halaman Aktif */}
      <div className="flex items-center gap-2.5 min-w-0">
        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            title={isSidebarCollapsed ? (isEn ? "Expand sidebar" : "Perluas sidebar") : (isEn ? "Collapse sidebar" : "Kecilkan sidebar")}
            className="hidden md:inline-flex items-center justify-center w-8 h-8 rounded-lg border border-border-subtle bg-canvas hover:bg-surface text-text-muted hover:text-text-primary transition-colors cursor-pointer shrink-0"
          >
            {isSidebarCollapsed ? (
              <PanelLeftOpen className="w-4 h-4" />
            ) : (
              <PanelLeftClose className="w-4 h-4" />
            )}
          </button>
        )}
        <div className="flex items-center gap-2 min-w-0">
          <h1 className="text-xs sm:text-sm font-bold text-text-primary tracking-tight truncate">
            {activeTitle}
          </h1>
          <TijarahBadge
            tijarahVariant="success"
            className="text-[10px] px-1.5 py-0.5 font-semibold shrink-0 hidden sm:inline-flex"
          >
            {t("activeBadge")}
          </TijarahBadge>
        </div>
      </div>

      {/* Ringkasan Cepat & Kontrol Operasional */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <div className="hidden md:flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-canvas border border-border-subtle text-[11px] font-mono tabular-nums text-text-primary">
          <Clock className="w-3.5 h-3.5 text-primary-sage shrink-0" />
          {formattedDate && <span className="text-text-muted font-sans">{formattedDate}</span>}
          <span className="font-bold">{formattedClock}</span>
        </div>

        <div className="hidden xl:flex items-center gap-1.5 mr-1 text-[11px]">
          <span className="px-2 py-1 rounded-md bg-canvas text-text-muted border border-border-subtle font-medium tabular-nums">
            SKU: <strong className="text-text-primary">{metrics.totalSku}</strong>
          </span>
          {metrics.lowStockCount > 0 && (
            <span className="px-2 py-1 rounded-md bg-[var(--badge-warning-bg)] text-status-warning border border-status-warning/30 font-medium tabular-nums">
              {t("lowStockAlert")} <strong>{metrics.lowStockCount}</strong>
            </span>
          )}
        </div>

        {/* Tombol Sinkronisasi Data Real-time */}
        <TijarahButton
          type="button"
          tijarahVariant="secondary"
          size="sm"
          isLoading={isRefreshing}
          onClick={onRefreshAll}
          className="text-xs px-2.5 h-8 font-medium flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? "animate-spin" : ""}`} />
          <span className="hidden sm:inline">{isEn ? "Sync Data" : "Sinkron Data"}</span>
        </TijarahButton>

        <LanguageSwitch />
        <ThemeSwitch />

        {/* Navigasi ke Admin Panel Terpusat */}
        <Link href={`/${locale}/admin`}>
          <TijarahButton
            type="button"
            tijarahVariant="secondary"
            size="sm"
            className="text-xs px-2.5 h-8 font-medium flex items-center gap-1.5"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-primary-sage" />
            <span className="hidden lg:inline">Admin Panel</span>
          </TijarahButton>
        </Link>

        {/* Navigasi Kembali ke Toko Belanja Konsumen */}
        <Link href={`/${locale}/shop`}>
          <TijarahButton
            type="button"
            tijarahVariant="secondary"
            size="sm"
            className="text-xs px-2.5 h-8 font-medium flex items-center gap-1.5"
          >
            <ShoppingBag className="w-3.5 h-3.5 text-primary-sage" />
            <span className="hidden md:inline">{isEn ? "Storefront" : "Ke Etalase"}</span>
          </TijarahButton>
        </Link>
      </div>
    </header>
  );
};

export default StoreHeader;
