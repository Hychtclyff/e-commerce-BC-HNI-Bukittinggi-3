"use client";

import React, { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Search, Loader2, Check, X } from "lucide-react";
import clsx from "clsx";

export interface AsyncSelectOption {
  id: string;
  label: string;
  description?: string;
  keywords?: string;
}

export interface TijarahAsyncSelectProps {
  value?: string;
  onChange: (value: string, option?: AsyncSelectOption) => void;
  options?: AsyncSelectOption[];
  loadOptions?: (query: string) => Promise<AsyncSelectOption[]>;
  placeholder?: string;
  searchPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
  className?: string;
  "aria-label"?: string;
}

interface MenuPosition {
  top?: number;
  bottom?: number;
  left: number;
  width: number;
  maxHeight: number;
}

export function TijarahAsyncSelect({
  value,
  onChange,
  options = [],
  loadOptions,
  placeholder = "Pilih opsi...",
  searchPlaceholder = "Ketik kata kunci untuk mencari...",
  emptyMessage = "Tidak ada opsi yang cocok.",
  disabled = false,
  className,
  "aria-label": ariaLabel,
}: TijarahAsyncSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [asyncOptions, setAsyncOptions] = useState<AsyncSelectOption[]>(options);
  const [menuPos, setMenuPos] = useState<MenuPosition | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!loadOptions) {
      setAsyncOptions(options);
    }
  }, [options, loadOptions]);

  const updateMenuPosition = useCallback(() => {
    if (!containerRef.current || typeof window === "undefined") return;
    const rect = containerRef.current.getBoundingClientRect();
    const gap = 6;
    const margin = 12;
    const spaceBelow = Math.max(100, window.innerHeight - rect.bottom - margin);
    const spaceAbove = Math.max(100, rect.top - margin);
    const shouldFlipUp = spaceBelow < 220 && spaceAbove > spaceBelow;

    const clampedWidth = Math.min(Math.max(rect.width, 240), window.innerWidth - margin * 2);
    const clampedLeft = Math.max(
      margin,
      Math.min(rect.left, window.innerWidth - clampedWidth - margin)
    );

    if (shouldFlipUp) {
      setMenuPos({
        bottom: window.innerHeight - rect.top + gap,
        left: clampedLeft,
        width: clampedWidth,
        maxHeight: Math.min(280, spaceAbove - gap),
      });
    } else {
      setMenuPos({
        top: rect.bottom + gap,
        left: clampedLeft,
        width: clampedWidth,
        maxHeight: Math.min(280, spaceBelow - gap),
      });
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    updateMenuPosition();
    const timer = setTimeout(() => searchInputRef.current?.focus(), 20);
    window.addEventListener("scroll", updateMenuPosition, true);
    window.addEventListener("resize", updateMenuPosition);
    return () => {
      clearTimeout(timer);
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
    if (!loadOptions || !isOpen) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      setIsLoading(true);
      try {
        const res = await loadOptions(query.trim());
        if (!cancelled) setAsyncOptions(res);
      } catch {
        if (!cancelled) setAsyncOptions([]);
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    }, 200);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query, isOpen, loadOptions]);

  const filteredOptions = useMemo(() => {
    const source = loadOptions ? asyncOptions : options;
    const q = query.trim().toLowerCase();
    if (!q || loadOptions) return source;
    return source.filter((opt) =>
      `${opt.id} ${opt.label} ${opt.description || ""} ${opt.keywords || ""}`
        .toLowerCase()
        .includes(q)
    );
  }, [loadOptions, asyncOptions, options, query]);

  const selectedOption = useMemo(
    () =>
      options.find((o) => o.id === value) ||
      asyncOptions.find((o) => o.id === value),
    [options, asyncOptions, value]
  );

  const menuNode =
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
              zIndex: 9999,
            }}
            className="rounded-xl border border-border-subtle bg-surface shadow-2xl overflow-hidden flex flex-col"
          >
            <div className="p-2 border-b border-border-subtle bg-canvas/60">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  ref={searchInputRef}
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={searchPlaceholder}
                  className="w-full pl-8 pr-7 py-1.5 text-xs rounded-lg border border-border-subtle bg-surface text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-primary-sage"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-text-muted hover:text-text-primary cursor-pointer"
                    aria-label="Hapus pencarian"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>
            </div>

            <div
              style={{ maxHeight: Math.max(120, menuPos.maxHeight - 52) }}
              className="overflow-y-auto p-1.5 space-y-0.5"
            >
              {isLoading ? (
                <div className="flex items-center justify-center gap-2 py-4 text-xs text-text-muted">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-primary-sage" />
                  <span>Mencari...</span>
                </div>
              ) : filteredOptions.length === 0 ? (
                <div className="py-4 px-3 text-center text-xs text-text-muted">
                  {emptyMessage}
                </div>
              ) : (
                filteredOptions.map((opt) => {
                  const isSelected = opt.id === value;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => {
                        onChange(opt.id, opt);
                        setIsOpen(false);
                        setQuery("");
                      }}
                      className={clsx(
                        "w-full text-left px-2.5 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer",
                        isSelected
                          ? "bg-primary-sage/12 text-primary-sage font-semibold"
                          : "text-text-primary hover:bg-canvas"
                      )}
                    >
                      <div className="min-w-0">
                        <p className="truncate">{opt.label}</p>
                        {opt.description && (
                          <p className="text-[10px] text-text-muted truncate">
                            {opt.description}
                          </p>
                        )}
                      </div>
                      {isSelected && <Check className="w-3.5 h-3.5 shrink-0 text-primary-sage" />}
                    </button>
                  );
                })
              )}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div ref={containerRef} className={clsx("relative w-full", className)}>
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-expanded={isOpen}
        onClick={() => !disabled && setIsOpen((prev) => !prev)}
        className={clsx(
          "w-full h-9 px-3 rounded-lg border border-border-subtle bg-surface text-left text-xs sm:text-sm flex items-center justify-between gap-2 transition-colors",
          disabled
            ? "opacity-60 cursor-not-allowed bg-canvas"
            : "cursor-pointer hover:border-primary-sage/60 focus:outline-none focus:ring-1 focus:ring-primary-sage"
        )}
      >
        <span className={clsx("truncate", selectedOption ? "text-text-primary font-medium" : "text-text-muted")}>
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <ChevronDown
          className={clsx(
            "w-4 h-4 text-text-muted shrink-0 transition-transform",
            isOpen && "rotate-180"
          )}
        />
      </button>
      {menuNode}
    </div>
  );
}
