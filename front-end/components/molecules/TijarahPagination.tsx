"use client";

import React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { TijarahButton } from "@/components/atom/tijarahButton";

export interface ITijarahPaginationProps {
  currentPage: number;
  totalItems: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  itemLabel?: string;
}

export const TijarahPagination: React.FC<ITijarahPaginationProps> = ({
  currentPage,
  totalItems,
  pageSize,
  onPageChange,
  itemLabel = "item",
}) => {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIdx = (safePage - 1) * pageSize;

  if (totalItems <= pageSize) return null;

  const pageNumbers = Array.from({ length: totalPages }, (_, idx) => idx + 1).filter(
    (p) => p === 1 || p === totalPages || Math.abs(p - safePage) <= 1,
  );

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 px-4 py-3 border-t border-border-subtle bg-canvas/40">
      <p className="text-xs text-text-muted">
        Menampilkan{" "}
        <strong className="text-text-primary">
          {startIdx + 1}-{Math.min(startIdx + pageSize, totalItems)}
        </strong>{" "}
        dari <strong className="text-text-primary">{totalItems}</strong> {itemLabel}
      </p>

      <div className="flex items-center gap-1.5">
        <TijarahButton
          type="button"
          size="sm"
          tijarahVariant="outline"
          isDisabled={safePage <= 1}
          onClick={() => onPageChange(Math.max(1, safePage - 1))}
          className="px-2.5 py-1 text-xs"
        >
          <ChevronLeft className="w-3.5 h-3.5" />
        </TijarahButton>

        {pageNumbers.map((pageNum, idx) => {
          const prev = pageNumbers[idx - 1];
          const showEllipsis = prev !== undefined && pageNum - prev > 1;
          return (
            <React.Fragment key={pageNum}>
              {showEllipsis && (
                <span className="px-1 text-xs text-text-muted">...</span>
              )}
              <TijarahButton
                type="button"
                size="sm"
                tijarahVariant={pageNum === safePage ? "primary" : "outline"}
                onClick={() => onPageChange(pageNum)}
                className="min-w-[30px] px-2 py-1 text-xs font-semibold tabular-nums"
              >
                {pageNum}
              </TijarahButton>
            </React.Fragment>
          );
        })}

        <TijarahButton
          type="button"
          size="sm"
          tijarahVariant="outline"
          isDisabled={safePage >= totalPages}
          onClick={() => onPageChange(Math.min(totalPages, safePage + 1))}
          className="px-2.5 py-1 text-xs"
        >
          <ChevronRight className="w-3.5 h-3.5" />
        </TijarahButton>
      </div>
    </div>
  );
};
