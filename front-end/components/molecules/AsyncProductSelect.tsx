"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { createPortal } from "react-dom";
import { Search, Loader2, Check, Package } from "lucide-react";
import apiClient from "@/lib/axios/client";

export interface AsyncProductOption {
  id: string;
  sku: string;
  name: string;
}

export interface AsyncProductSelectProps {
  selectedIds: string[];
  fallbackProducts?: AsyncProductOption[];
  onSelect: (product: AsyncProductOption) => void;
  placeholder?: string;
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

export function AsyncProductSelect({
  selectedIds,
  fallbackProducts = [],
  onSelect,
  placeholder = "Ketik nama atau SKU produk untuk mencari...",
}: AsyncProductSelectProps) {
  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [options, setOptions] = useState<AsyncProductOption[]>(fallbackProducts);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);

  const updateMenuPosition = useCallback(() => {
    if (!containerRef.current || typeof window === "undefined") return;
    const rect = containerRef.current.getBoundingClientRect();
    const gap = 6;
    const margin = 12;
    const spaceBelow = Math.max(80, window.innerHeight - rect.bottom - margin);
    const spaceAbove = Math.max(80, rect.top - margin);
    const shouldFlipUp = spaceBelow < 200 && spaceAbove > spaceBelow;

    const clampedWidth = Math.min(rect.width, window.innerWidth - margin * 2);
    const clampedLeft = Math.max(
      margin,
      Math.min(rect.left, window.innerWidth - clampedWidth - margin)
    );

    if (shouldFlipUp) {
      setMenuPos({
        bottom: window.innerHeight - rect.top + gap,
        left: clampedLeft,
        width: clampedWidth,
        maxHeight: Math.min(240, spaceAbove - gap),
      });
    } else {
      setMenuPos({
        top: rect.bottom + gap,
        left: clampedLeft,
        width: clampedWidth,
        maxHeight: Math.min(240, spaceBelow - gap),
      });
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();
    window.addEventListener("scroll", updateMenuPosition, true);
    window.addEventListener("resize", updateMenuPosition);
    return () => {
      window.removeEventListener("scroll", updateMenuPosition, true);
      window.removeEventListener("resize", updateMenuPosition);
    };
  }, [isOpen, updateMenuPosition]);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        containerRef.current &&
        !containerRef.current.contains(target) &&
        (!menuRef.current || !menuRef.current.contains(target))
      ) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, []);

  useEffect(() => {
    const trimmed = query.trim();
    if (!isOpen) return;

    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const res = await apiClient.get("/products", {
          params: {
            ...(trimmed ? { search: trimmed } : {}),
            limit: 20,
          },
          skipAuthRedirect: true,
          skipGlobalToast: true,
        } as any);
        if (cancelled) return;
        const rows = res.data?.data?.products || res.data?.data || [];
        if (Array.isArray(rows) && rows.length > 0) {
          setOptions(
            rows.map((p: any) => ({
              id: String(p.id),
              sku: String(p.sku || "-"),
              name: String(p.name || p.productName || "Produk"),
            }))
          );
          return;
        }
      } catch {
        // Fallback to local list filter
      } finally {
        if (!cancelled) setIsLoading(false);
      }

      if (!cancelled) {
        const qLower = trimmed.toLowerCase();
        setOptions(
          fallbackProducts.filter(
            (p) =>
              !qLower ||
              p.name.toLowerCase().includes(qLower) ||
              (p.sku || "").toLowerCase().includes(qLower)
          )
        );
      }
    }, 250);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, isOpen, fallbackProducts]);

  const filteredOptions = options.filter((p) => {
    if (selectedIds.includes(p.id)) return false;
    const qLower = query.trim().toLowerCase();
    if (!qLower) return true;
    return (
      p.name.toLowerCase().includes(qLower) ||
      (p.sku || "").toLowerCase().includes(qLower)
    );
  });

  const dropdownMenu =
    isOpen && menuPos && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            style={{
              position: "fixed",
              top: menuPos.top,
              bottom: menuPos.bottom,
              left: menuPos.left,
              width: menuPos.width,
              maxHeight: menuPos.maxHeight,
              zIndex: 9999,
            }}
            className="overflow-y-auto rounded-xl border border-border-subtle bg-surface shadow-2xl p-1 space-y-0.5"
          >
            {isLoading && filteredOptions.length === 0 ? (
              <div className="py-4 text-center text-xs text-text-muted flex items-center justify-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Mencari produk...</span>
              </div>
            ) : filteredOptions.length === 0 ? (
              <div className="py-4 text-center text-xs text-text-muted">
                Tidak ada produk yang cocok.
              </div>
            ) : (
              filteredOptions.map((prod) => (
                <button
                  key={prod.id}
                  type="button"
                  onClick={() => {
                    onSelect(prod);
                    setQuery("");
                    setIsOpen(false);
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg hover:bg-primary-sage/10 text-left transition-colors cursor-pointer"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <Package className="w-3.5 h-3.5 text-primary-sage shrink-0" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-text-primary truncate">
                        {prod.name}
                      </p>
                      <p className="text-[10px] font-mono text-text-muted">{prod.sku}</p>
                    </div>
                  </div>
                  <Check className="w-3.5 h-3.5 text-primary-sage opacity-0 group-hover:opacity-100 shrink-0" />
                </button>
              ))
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative">
        <Search className="w-3.5 h-3.5 text-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => setIsOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setIsOpen(true);
          }}
          placeholder={placeholder}
          className="w-full pl-8 pr-8 py-2 text-xs rounded-xl border border-border-subtle bg-surface text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-primary-sage/40"
        />
        {isLoading && (
          <Loader2 className="w-3.5 h-3.5 text-primary-sage animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
        )}
      </div>
      {dropdownMenu}
    </div>
  );
}

export default AsyncProductSelect;
