"use client";

import React, { useEffect, useState } from "react";
import { adminApi, SystemAssetItem } from "@/modules/admin/api/admin.api";

interface BankLogoProps {
  code: string;
  label?: string;
}

export function BankLogo({ code, label }: BankLogoProps) {
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const cleanCode = code.replace(/^(VA_|EWALLET_)/, "").toUpperCase();

  useEffect(() => {
    let mounted = true;
    adminApi.getPublicAssets().then((assets: SystemAssetItem[]) => {
      if (!mounted) return;
      const matched = assets.find(
        (a) =>
          a.category === "BANK" &&
          a.imageUrl &&
          a.assetKey.replace(/^BANK_/, "").toUpperCase() === cleanCode
      );
      if (matched?.imageUrl) setLogoUrl(matched.imageUrl);
    });
    return () => {
      mounted = false;
    };
  }, [cleanCode]);

  if (logoUrl) {
    return (
      <div className="h-7 w-12 rounded-md border border-border-subtle bg-white p-1 flex items-center justify-center shrink-0">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={logoUrl} alt={label || cleanCode} className="h-full w-full object-contain" />
      </div>
    );
  }

  return (
    <div className="h-7 min-w-[44px] px-1.5 rounded-md border border-border-subtle bg-canvas text-text-primary text-[10px] font-bold tracking-tight flex items-center justify-center shrink-0">
      {label || cleanCode}
    </div>
  );
}
