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

  const [imgFailed, setImgFailed] = useState(false);

  const desktopSrc = !imgFailed && asset?.desktopUrl ? asset.desktopUrl : fallbackSrc;
  const mobileSrc = !imgFailed && asset?.mobileUrl ? asset.mobileUrl : desktopSrc;

  return (
    <picture>
      {mobileSrc && <source media="(max-width: 767px)" srcSet={mobileSrc} />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={desktopSrc}
        alt={asset?.altText || alt}
        style={style}
        className={className}
        onError={() => setImgFailed(true)}
      />
    </picture>
  );
}

export function PageHeroBackground({ pageKey }: { pageKey: string }) {
  const [asset, setAsset] = useState<{ desktopUrl: string; mobileUrl?: string | null; altText?: string } | null>(null);
  const [imgFailed, setImgFailed] = useState(false);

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

  const desktopSrc = !imgFailed && asset?.desktopUrl ? asset.desktopUrl : "/images/bc3-storefront.jpg";
  const mobileSrc = !imgFailed && asset?.mobileUrl ? asset.mobileUrl : desktopSrc;

  return (
    <div className="relative w-full max-w-4xl mx-auto h-44 sm:h-56 rounded-2xl overflow-hidden border border-border-subtle shadow-sm mb-2">
      <picture>
        {mobileSrc && <source media="(max-width: 767px)" srcSet={mobileSrc} />}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src={desktopSrc}
          alt={asset?.altText || pageKey}
          className="w-full h-full object-cover object-center"
          onError={() => setImgFailed(true)}
        />
      </picture>
    </div>
  );
}
