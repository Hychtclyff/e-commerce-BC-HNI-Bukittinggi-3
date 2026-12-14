"use client";

import React from "react";
import { useLocale } from "next-intl";
import { ExternalLink, MapPin, PackageCheck, AlertCircle } from "lucide-react";
import { CourierLogo } from "@/components/atom/CourierLogo";
import { formatCurrency } from "@/utils/formatters";

export interface BiteshipHistoryItem {
  status: string;
  note?: string;
  updatedAt?: string;
  waybillId?: string;
}

export interface BiteshipTrackingCardProps {
  courierName?: string | null;
  trackingNumber?: string | null;
  biteshipOrderId?: string | null;
  biteshipStatus?: string | null;
  biteshipTrackingUrl?: string | null;
  biteshipPrice?: number | null;
  estimatedShippingCost?: number | null;
  biteshipHistory?: BiteshipHistoryItem[];
  className?: string;
}

const BITESHIP_STATUS_LABELS: Record<string, { labelId: string; labelEn: string; tone: string }> = {
  placed: { labelId: "Order Dibuat", labelEn: "Order Placed", tone: "bg-slate-100 text-slate-700 border-slate-200" },
  confirmed: { labelId: "Dikonfirmasi Kurir", labelEn: "Courier Confirmed", tone: "bg-sky-50 text-sky-700 border-sky-200" },
  allocated: { labelId: "Kurir Dialokasikan", labelEn: "Courier Allocated", tone: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  picking_up: { labelId: "Menuju Penjemputan", labelEn: "Picking Up", tone: "bg-amber-50 text-amber-700 border-amber-200" },
  picked: { labelId: "Paket Dijemput", labelEn: "Picked Up", tone: "bg-amber-50 text-amber-700 border-amber-200" },
  dropping_off: { labelId: "Dalam Pengantaran", labelEn: "Out for Delivery", tone: "bg-primary-sage/15 text-primary-sage border-primary-sage/30" },
  delivered: { labelId: "Paket Terkirim", labelEn: "Delivered", tone: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  on_hold: { labelId: "Ditahan Kurir", labelEn: "On Hold", tone: "bg-amber-50 text-amber-800 border-amber-300" },
  rejected: { labelId: "Ditolak Kurir", labelEn: "Rejected", tone: "bg-rose-50 text-rose-700 border-rose-200" },
  cancelled: { labelId: "Dibatalkan", labelEn: "Cancelled", tone: "bg-rose-50 text-rose-700 border-rose-200" },
  returned: { labelId: "Dikembalikan ke Pengirim", labelEn: "Returned to Sender", tone: "bg-rose-50 text-rose-700 border-rose-200" },
  return_in_transit: { labelId: "Dalam Proses Pengembalian", labelEn: "Return in Transit", tone: "bg-amber-50 text-amber-800 border-amber-300" },
  disposed: { labelId: "Paket Dimusnahkan", labelEn: "Disposed", tone: "bg-rose-50 text-rose-700 border-rose-200" },
  courier_not_found: { labelId: "Kurir Tidak Ditemukan", labelEn: "Courier Not Found", tone: "bg-rose-50 text-rose-700 border-rose-200" },
  schedule_failed: { labelId: "Jadwal Pickup Gagal", labelEn: "Pickup Schedule Failed", tone: "bg-rose-50 text-rose-700 border-rose-200" },
};

export function formatBiteshipStatus(status?: string | null, isEn = false): { label: string; tone: string } {
  const key = String(status || "").toLowerCase().trim();
  if (BITESHIP_STATUS_LABELS[key]) {
    return {
      label: isEn ? BITESHIP_STATUS_LABELS[key].labelEn : BITESHIP_STATUS_LABELS[key].labelId,
      tone: BITESHIP_STATUS_LABELS[key].tone,
    };
  }
  return {
    label: status ? status.toUpperCase() : isEn ? "Awaiting Pickup" : "Menunggu Pickup",
    tone: "bg-slate-100 text-slate-700 border-slate-200",
  };
}

export const BiteshipTrackingCard: React.FC<BiteshipTrackingCardProps> = ({
  courierName,
  trackingNumber,
  biteshipOrderId,
  biteshipStatus,
  biteshipTrackingUrl,
  biteshipPrice,
  estimatedShippingCost,
  biteshipHistory = [],
  className = "",
}) => {
  const locale = useLocale();
  const isEn = locale === "en";
  const statusInfo = formatBiteshipStatus(biteshipStatus, isEn);
  const hasPriceAdjustment =
    biteshipPrice != null &&
    biteshipPrice > 0 &&
    estimatedShippingCost != null &&
    Math.abs(biteshipPrice - estimatedShippingCost) > 0;

  return (
    <div className={`rounded-2xl border border-border-subtle bg-surface p-4 space-y-3 ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <CourierLogo
            courierCode={courierName || undefined}
            name={courierName || undefined}
            size="md"
          />
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-text-primary">
                {courierName || "Pengiriman Biteship"}
              </span>
              <span
                className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${statusInfo.tone}`}
              >
                {statusInfo.label}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[11px] text-text-muted mt-0.5 flex-wrap">
              {trackingNumber && (
                <span className="font-mono font-semibold text-text-primary">
                  Resi: {trackingNumber}
                </span>
              )}
              {biteshipOrderId && (
                <span className="font-mono text-[10px] opacity-75">
                  ID: {biteshipOrderId}
                </span>
              )}
            </div>
          </div>
        </div>

        {biteshipTrackingUrl && (
          <a
            href={biteshipTrackingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-xs font-bold text-primary-sage hover:underline px-3 py-1.5 rounded-xl border border-primary-sage/30 bg-primary-sage/5"
          >
            <MapPin className="w-3.5 h-3.5" />
            <span>{isEn ? "Track Live" : "Lacak Live"}</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        )}
      </div>

      {hasPriceAdjustment && (
        <div className="flex items-start gap-2 rounded-xl border border-amber-300 bg-amber-50/70 px-3 py-2 text-[11px] text-amber-900">
          <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600" />
          <span>
            {isEn ? "Actual Biteship rate adjustment:" : "Penyesuaian tarif aktual Biteship:"}{" "}
            <strong>{formatCurrency(biteshipPrice!)}</strong> ({isEn ? "initial estimate" : "estimasi awal"}{" "}
            {formatCurrency(estimatedShippingCost!)}).
          </span>
        </div>
      )}

      {biteshipHistory.length > 0 && (
        <div className="border-t border-border-subtle pt-3 space-y-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-1.5">
            <PackageCheck className="w-3.5 h-3.5 text-primary-sage" />
            {isEn ? "Real-time Tracking History" : "Riwayat Pelacakan Real-time"}
          </p>
          <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
            {[...biteshipHistory].reverse().map((item, idx) => {
              const info = formatBiteshipStatus(item.status, isEn);
              return (
                <div key={idx} className="flex items-start gap-2.5 text-xs">
                  <span
                    className={`mt-1.5 h-2 w-2 rounded-full shrink-0 ${
                      idx === 0 ? "bg-primary-sage ring-4 ring-primary-sage/20" : "bg-slate-300"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-text-primary text-[11px]">
                        {info.label}
                      </span>
                      {item.updatedAt && (
                        <span className="text-[10px] text-text-muted shrink-0">
                          {new Date(item.updatedAt).toLocaleString("id-ID", {
                            day: "2-digit",
                            month: "short",
                            hour: "2-digit",
                            minute: "2-digit",
                          })}
                        </span>
                      )}
                    </div>
                    {item.note && (
                      <p className="text-[11px] text-text-muted leading-snug">{item.note}</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
