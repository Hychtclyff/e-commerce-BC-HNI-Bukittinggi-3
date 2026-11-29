"use client";

import React, { useEffect, useState } from "react";
import { storeApi } from "@/modules/store/api/store.api";

export interface LandingAssetPictureProps {
  pageKey: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  style?: React.CSSProperties;
}

export function LandingAssetPicture({
  pageKey,
  fallbackSrc = "/images/bc3-storefront.jpg",
  alt,
  className = "w-full h-full object-cover",
  style,
}: LandingAssetPictureProps) {
  const [asset, setAsset] = useState<{
    desktopUrl: string;
    mobileUrl?: string | null;
    altText?: string;
  } | null>(null);

  useEffect(() => {
    let mounted = true;
    storeApi
      .getPublicLandingAssets(pageKey)
      .then((rows) => {
        if (mounted && Array.isArray(rows) && rows.length > 0 && rows[0]?.desktopUrl) {
          setAsset(rows[0]);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [pageKey]);

  const desktopSrc = asset?.desktopUrl || fallbackSrc;
  const mobileSrc = asset?.mobileUrl || desktopSrc;

  return (
    <picture>
      {mobileSrc && <source media="(max-width: 767px)" srcSet={mobileSrc} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={desktopSrc}
        alt={asset?.altText || alt}
        style={style}
        className={className}
      />
    </picture>
  );
}

export function PageHeroBackground({ pageKey }: { pageKey: string }) {
  const [asset, setAsset] = useState<{ desktopUrl: string; mobileUrl?: string | null; altText?: string } | null>(null);

  useEffect(() => {
    let mounted = true;
    storeApi
      .getPublicLandingAssets(pageKey)
      .then((rows) => {
        if (mounted && Array.isArray(rows) && rows.length > 0 && rows[0]?.desktopUrl) {
          setAsset(rows[0]);
        }
      })
      .catch(() => {});
    return () => {
      mounted = false;
    };
  }, [pageKey]);

  if (!asset) return null;

  return (
    <div className="relative w-full max-w-4xl mx-auto h-44 sm:h-56 rounded-2xl overflow-hidden border border-border-subtle shadow-sm mb-2">
      <picture>
        {asset.mobileUrl && <source media="(max-width: 767px)" srcSet={asset.mobileUrl} />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={asset.desktopUrl}
          alt={asset.altText || pageKey}
          className="w-full h-full object-cover object-center"
        />
      </picture>
    </div>
  );
}
