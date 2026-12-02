"use client";

import React, { useEffect, useState } from "react";
import { Truck, Bus, Zap, Package } from "lucide-react";
import { adminApi, SystemAssetItem } from "@/modules/admin/api/admin.api";

interface CourierLogoProps {
  courierCode?: string;
  name?: string;
  size?: "sm" | "md" | "lg";
  className?: string;
}

interface BrandSpec {
  label: string;
  sub?: string;
  bg: string;
  text: string;
  border: string;
  isTravel?: boolean;
  isInstant?: boolean;
}

function resolveBrand(courierCode?: string, name?: string): BrandSpec | null {
  const key = `${courierCode || ""} ${name || ""}`.toLowerCase();

  if (key.includes("jne")) {
    return { label: "JNE", bg: "bg-[#003B73]", text: "text-white", border: "border-[#002855]" };
  }
  if (key.includes("j&t") || key.includes("jnt")) {
    return { label: "J&T", bg: "bg-[#E11D48]", text: "text-white", border: "border-[#BE123C]" };
  }
  if (key.includes("sicepat")) {
    return { label: "SiCepat", bg: "bg-[#D92B2B]", text: "text-white", border: "border-[#B91C1C]" };
  }
  if (key.includes("anteraja")) {
    return { label: "AnterAja", bg: "bg-[#DB2777]", text: "text-white", border: "border-[#BE185D]" };
  }
  if (key.includes("pos")) {
    return { label: "POS", sub: "ID", bg: "bg-[#EA580C]", text: "text-white", border: "border-[#C2410C]" };
  }
  if (key.includes("ninja")) {
    return { label: "NINJA", bg: "bg-[#111827]", text: "text-[#EF4444]", border: "border-[#374151]" };
  }
  if (key.includes("lion")) {
    return { label: "LION", bg: "bg-[#E11D48]", text: "text-white", border: "border-[#9F1239]" };
  }
  if (key.includes("paxel")) {
    return { label: "PAXEL", bg: "bg-[#6D28D9]", text: "text-white", border: "border-[#5B21B6]" };
  }
  if (key.includes("gosend") || key.includes("gojek")) {
    return { label: "GoSend", bg: "bg-[#00AA13]", text: "text-white", border: "border-[#00880F]", isInstant: true };
  }
  if (key.includes("grab")) {
    return { label: "Grab", bg: "bg-[#00B14F]", text: "text-white", border: "border-[#008C3E]", isInstant: true };
  }
  if (key.includes("tiki")) {
    return { label: "TIKI", bg: "bg-[#1D4ED8]", text: "text-white", border: "border-[#1E40AF]" };
  }
  if (key.includes("idexpress") || key.includes("id_express")) {
    return { label: "ID", sub: "EXP", bg: "bg-[#DC2626]", text: "text-white", border: "border-[#991B1B]" };
  }
  if (key.includes("binter")) {
    return { label: "BINTER", bg: "bg-[#0F766E]", text: "text-white", border: "border-[#115E59]", isTravel: true };
  }
  if (key.includes("bsw")) {
    return { label: "BSW", bg: "bg-[#1E40AF]", text: "text-white", border: "border-[#1E3A8A]", isTravel: true };
  }
  if (key.includes("sinarmas")) {
    return { label: "SINAR", bg: "bg-[#B45309]", text: "text-white", border: "border-[#92400E]", isTravel: true };
  }
  if (key.includes("travel") || key.includes("pool") || key.includes("bus")) {
    return { label: "TRAVEL", bg: "bg-[#0369A1]", text: "text-white", border: "border-[#075985]", isTravel: true };
  }
  if (key.includes("pickup") || key.includes("ambil")) {
    return { label: "OUTLET", bg: "bg-[#059669]", text: "text-white", border: "border-[#047857]" };
  }

  return null;
}

const SIZE_MAP = {
  sm: "h-7 w-11 text-[9px]",
  md: "h-9 w-14 text-[10px]",
  lg: "h-11 w-16 text-[11px]",
};

export function CourierLogo({
  courierCode,
  name,
  size = "md",
  className = "",
}: CourierLogoProps) {
  const brand = resolveBrand(courierCode, name);
  const sizeClass = SIZE_MAP[size];
  const [customLogoUrl, setCustomLogoUrl] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    const key = `${courierCode || ""} ${name || ""}`.toLowerCase();
    adminApi.getPublicAssets().then((assets: SystemAssetItem[]) => {
      if (!mounted) return;
      const matched = assets.find((a) => {
        if (a.category !== "COURIER" || !a.imageUrl) return false;
        const shortKey = a.assetKey.replace(/^COURIER_/, "").toLowerCase();
        return key.includes(shortKey);
      });
      if (matched?.imageUrl) setCustomLogoUrl(matched.imageUrl);
    });
    return () => {
      mounted = false;
    };
  }, [courierCode, name]);

  if (customLogoUrl) {
    return (
      <div
        className={`inline-flex shrink-0 items-center justify-center rounded-lg border border-border-subtle bg-white p-1 shadow-xs overflow-hidden ${sizeClass} ${className}`}
        title={name || courierCode || "Kurir"}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={customLogoUrl} alt={name || courierCode || "Kurir"} className="h-full w-full object-contain" />
      </div>
    );
  }

  if (!brand) {
    return (
      <div
        className={`inline-flex shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-600 ${sizeClass} ${className}`}
        title={name || courierCode || "Kurir"}
      >
        <Truck className="h-4 w-4" />
      </div>
    );
  }

  return (
    <div
      className={`inline-flex shrink-0 flex-col items-center justify-center rounded-lg border font-extrabold tracking-tight shadow-xs select-none ${brand.bg} ${brand.text} ${brand.border} ${sizeClass} ${className}`}
      title={name || brand.label}
    >
      <div className="flex items-center gap-0.5 leading-none">
        {brand.isTravel && <Bus className="h-2.5 w-2.5 opacity-90" />}
        {brand.isInstant && <Zap className="h-2.5 w-2.5 opacity-90" />}
        {!brand.isTravel && !brand.isInstant && brand.label === "OUTLET" && (
          <Package className="h-2.5 w-2.5 opacity-90" />
        )}
        <span>{brand.label}</span>
      </div>
      {brand.sub && (
        <span className="text-[7px] font-bold opacity-85 leading-none mt-0.5">
          {brand.sub}
        </span>
      )}
    </div>
  );
}
