"use client";

import React from "react";
import { Link, usePathname } from "@/lib/i18n/navigation";
import { useLocale } from "next-intl";
import { HelpCircle, Truck, RotateCcw, ShieldCheck, FileText, ChevronRight } from "lucide-react";
import clsx from "clsx";

export function PolicySidebarNav() {
  const pathname = usePathname();
  const locale = useLocale();
  const isEn = locale === "en";

  const items = [
    {
      href: "/faq",
      label: isEn ? "FAQ & SOP" : "Tanya Jawab & SOP",
      icon: HelpCircle,
    },
    {
      href: "/shipping",
      label: isEn ? "Shipping & Courier Rates" : "Tarif Ekspedisi & Pengiriman",
      icon: Truck,
    },
    {
      href: "/returns",
      label: isEn ? "Return & Bulk Policy" : "Kebijakan Retur Koli",
      icon: RotateCcw,
    },
    {
      href: "/privacy",
      label: isEn ? "Privacy Policy" : "Kebijakan Privasi",
      icon: ShieldCheck,
    },
    {
      href: "/terms",
      label: isEn ? "Terms & Conditions" : "Syarat & Ketentuan",
      icon: FileText,
    },
  ];

  return (
    <aside className="rounded-2xl border border-border-subtle bg-surface p-3 space-y-1.5 lg:sticky lg:top-24">
      <p className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-text-muted">
        {isEn ? "Information Center" : "Pusat Informasi & SOP"}
      </p>
      <nav className="space-y-1">
        {items.map((item) => {
          const Icon = item.icon;
          const isActive = pathname === item.href || pathname?.startsWith(`${item.href}/`);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={clsx(
                "flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs font-semibold transition-colors border",
                isActive
                  ? "bg-primary-sage/12 text-primary-sage border-primary-sage/30 font-bold"
                  : "border-transparent text-text-muted hover:text-text-primary hover:bg-canvas"
              )}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </span>
              <ChevronRight className="w-3.5 h-3.5 shrink-0 opacity-60" />
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}
