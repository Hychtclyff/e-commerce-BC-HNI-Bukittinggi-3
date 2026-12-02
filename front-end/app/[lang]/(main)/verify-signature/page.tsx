"use client";

import React, { Suspense, useEffect, useState } from "react";
import { useSearchParams, useParams } from "next/navigation";
import { Link } from "@/lib/i18n/navigation";
import apiClient from "@/lib/axios/client";
import { formatCurrency, formatDate } from "@/utils/formatters";
import {
  ShieldCheck,
  ShieldAlert,
  Loader2,
  UserCheck,
  Package,
  MapPin,
  Clock,
  ArrowLeft,
} from "lucide-react";

interface VerifyResponse {
  verified: boolean;
  type: "ORDER_ESIGN" | "STAFF_ESIGN";
  approver: {
    name: string;
    role: string;
    signatureCode: string;
    signatureTitle: string;
    payloadHash?: string | null;
    signatureStatus: string;
    approvedAt: string;
  };
  order?: {
    id: string;
    orderNumber: string;
    orderStatus: string;
    paymentStatus: string;
    paymentMethod: string;
    shippingType: string;
    shippingCourier?: string | null;
    trackingNumber?: string | null;
    shippingAddressText?: string | null;
    recipientName?: string | null;
    subtotal: number;
    shippingCost: number;
    discountAmount: number;
    totalAmount: number;
    totalTpPoints: number;
    createdAt: string;
    updatedAt: string;
    items: Array<{
      id: string;
      productName: string;
      sku?: string | null;
      qty: number;
      unitPrice: number;
      totalPrice: number;
      tpPoints: number;
    }>;
  };
  recentOrders?: Array<{
    id: string;
    orderNumber: string;
    recipientName: string;
    orderStatus: string;
    totalAmount: number;
    updatedAt: string;
  }>;
}

function VerifySignatureContent() {
  const searchParams = useSearchParams();
  const params = useParams();
  const lang = String(params?.lang || "id");
  const isEn = lang === "en";
  const token = searchParams.get("token") || "";

  const [data, setData] = useState<VerifyResponse | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!token) {
      setErrorMsg(
        isEn
          ? "Missing cryptographic barcode token. Manual URL access without scanning an official QR code is not permitted."
          : "Token barcode kriptografis tidak ditemukan. Akses manual tanpa scan QR resmi tidak diizinkan."
      );
      setIsLoading(false);
      return;
    }

    let mounted = true;
    setIsLoading(true);
    apiClient
      .get<{ status: string; data: VerifyResponse }>("/checkout/esignature/verify", {
        params: { token },
      })
      .then((res) => {
        if (mounted) {
          setData(res.data?.data ?? (res.data as any));
          setErrorMsg(null);
        }
      })
      .catch((err: any) => {
        if (mounted) {
          setErrorMsg(
            err?.response?.data?.message ||
              err?.data?.message ||
              err?.message ||
              (isEn ? "Invalid or tampered e-signature token." : "Token e-signature tidak valid atau telah dimodifikasi.")
          );
        }
      })
      .finally(() => {
        if (mounted) setIsLoading(false);
      });

    return () => {
      mounted = false;
    };
  }, [token, isEn]);

  return (
    <div className="min-h-[75vh] w-full max-w-3xl mx-auto px-4 py-10">
      <div className="mb-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-muted hover:text-primary-sage transition-colors"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{isEn ? "Back to Home" : "Kembali ke Beranda"}</span>
        </Link>
      </div>

      {isLoading ? (
        <div className="rounded-2xl border border-border-subtle bg-surface p-10 flex flex-col items-center justify-center gap-3 text-center">
          <Loader2 className="w-8 h-8 animate-spin text-primary-sage" />
          <p className="text-sm font-semibold text-text-primary">
            {isEn ? "Verifying digital signature..." : "Memverifikasi tanda tangan digital..."}
          </p>
        </div>
      ) : errorMsg || !data ? (
        <div className="rounded-2xl border border-status-danger/30 bg-status-danger/5 p-8 text-center space-y-3">
          <div className="w-12 h-12 rounded-2xl bg-status-danger/10 text-status-danger flex items-center justify-center mx-auto">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="text-lg font-extrabold text-text-primary">
            {isEn ? "Verification Rejected" : "Verifikasi E-Signature Ditolak"}
          </h1>
          <p className="text-xs sm:text-sm text-text-muted max-w-md mx-auto leading-relaxed">
            {errorMsg}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Verification Banner */}
          <div className="rounded-2xl border border-status-success/30 bg-status-success/5 p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-status-success/15 text-status-success flex items-center justify-center shrink-0">
                <ShieldCheck className="w-6 h-6" />
              </div>
              <div>
                <span className="inline-block px-2 py-0.5 rounded-md bg-status-success/15 text-status-success text-[10px] font-bold uppercase tracking-wider mb-1">
                  {isEn ? "Cryptographically Verified" : "Terverifikasi Barcode Resmi"}
                </span>
                <h1 className="text-lg font-extrabold text-text-primary">
                  {data.approver.signatureTitle}
                </h1>
                <p className="text-xs text-text-muted mt-0.5 font-mono">
                  Kode: {data.approver.signatureCode}
                </p>
              </div>
            </div>
            <div className="text-left sm:text-right text-xs text-text-muted">
              <span className="block font-semibold text-text-primary">
                Status: {data.approver.signatureStatus}
              </span>
              <span className="inline-flex items-center gap-1 mt-0.5">
                <Clock className="w-3 h-3" />
                {formatDate(data.approver.approvedAt)}
              </span>
            </div>
          </div>

          {/* Approver Info Card */}
          <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-3">
            <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted flex items-center gap-1.5">
              <UserCheck className="w-4 h-4 text-primary-sage" />
              {isEn ? "Approved / Signed By" : "Disahkan / Disetujui Oleh"}
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div className="p-3 rounded-xl bg-canvas border border-border-subtle">
                <span className="text-text-muted block text-[10px] uppercase font-semibold">
                  {isEn ? "Officer Name" : "Nama Petugas"}
                </span>
                <span className="font-bold text-sm text-text-primary mt-0.5 block">
                  {data.approver.name}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-canvas border border-border-subtle">
                <span className="text-text-muted block text-[10px] uppercase font-semibold">
                  {isEn ? "Role / Authority" : "Jabatan / Role"}
                </span>
                <span className="font-bold text-sm text-primary-sage mt-0.5 block">
                  {data.approver.role}
                </span>
              </div>
              <div className="p-3 rounded-xl bg-canvas border border-border-subtle">
                <span className="text-text-muted block text-[10px] uppercase font-semibold">
                  {isEn ? "Signature Code" : "Kode Pengesahan"}
                </span>
                <span className="font-mono font-bold text-xs text-text-primary mt-0.5 block break-all">
                  {data.approver.signatureCode}
                </span>
              </div>
            </div>
          </div>

          {/* Order Detail Section (for Order Barcode Scan) */}
          {data.order && (
            <div className="rounded-2xl border border-border-subtle bg-surface overflow-hidden">
              <div className="p-5 border-b border-border-subtle flex flex-wrap items-center justify-between gap-2 bg-canvas/50">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-text-muted flex items-center gap-1">
                    <Package className="w-3.5 h-3.5 text-primary-sage" />
                    {isEn ? "Verified Order Details" : "Detail Pesanan Terverifikasi"}
                  </span>
                  <h3 className="text-base font-extrabold text-text-primary font-mono mt-0.5">
                    #{data.order.orderNumber}
                  </h3>
                </div>
                <div className="text-right text-xs">
                  <span className="px-2.5 py-1 rounded-full bg-primary-sage/15 text-primary-sage font-bold">
                    {data.order.orderStatus}
                  </span>
                </div>
              </div>

              <div className="p-5 space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="p-3 rounded-xl bg-canvas border border-border-subtle space-y-1">
                    <span className="text-[10px] uppercase font-bold text-text-muted">Penerima</span>
                    <p className="font-bold text-text-primary">{data.order.recipientName || "-"}</p>
                    <p className="text-text-muted">
                      Pembayaran: {data.order.paymentMethod} ({data.order.paymentStatus})
                    </p>
                  </div>
                  <div className="p-3 rounded-xl bg-canvas border border-border-subtle space-y-1">
                    <span className="text-[10px] uppercase font-bold text-text-muted flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-primary-sage" />
                      Pengiriman
                    </span>
                    <p className="font-semibold text-text-primary">
                      {data.order.shippingType === "PICKUP"
                        ? "Ambil di Outlet"
                        : data.order.shippingCourier || "Kurir Pengiriman"}
                    </p>
                    {data.order.shippingAddressText && (
                      <p className="text-text-muted">{data.order.shippingAddressText}</p>
                    )}
                    {data.order.trackingNumber && (
                      <p className="font-mono text-primary-sage font-bold">
                        Resi: {data.order.trackingNumber}
                      </p>
                    )}
                  </div>
                </div>

                <div className="border border-border-subtle rounded-xl overflow-hidden">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-canvas/60 border-b border-border-subtle text-[10px] uppercase text-text-muted font-bold">
                        <th className="py-2 px-3">Produk</th>
                        <th className="py-2 px-3 text-center">Qty</th>
                        <th className="py-2 px-3 text-right">Harga</th>
                        <th className="py-2 px-3 text-right">Subtotal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border-subtle">
                      {data.order.items.map((item) => (
                        <tr key={item.id}>
                          <td className="py-2 px-3 font-semibold text-text-primary">{item.productName}</td>
                          <td className="py-2 px-3 text-center font-bold">{item.qty}</td>
                          <td className="py-2 px-3 text-right text-text-muted">
                            {formatCurrency(item.unitPrice)}
                          </td>
                          <td className="py-2 px-3 text-right font-bold text-text-primary">
                            {formatCurrency(item.totalPrice)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-col items-end space-y-1 pt-2 border-t border-border-subtle">
                  <div className="flex gap-6 text-text-muted">
                    <span>Subtotal:</span>
                    <span className="font-semibold text-text-primary">
                      {formatCurrency(data.order.subtotal)}
                    </span>
                  </div>
                  {data.order.shippingCost > 0 && (
                    <div className="flex gap-6 text-text-muted">
                      <span>Ongkir:</span>
                      <span className="font-semibold text-text-primary">
                        {formatCurrency(data.order.shippingCost)}
                      </span>
                    </div>
                  )}
                  {data.order.discountAmount > 0 && (
                    <div className="flex gap-6 text-status-success">
                      <span>Diskon:</span>
                      <span className="font-semibold">
                        -{formatCurrency(data.order.discountAmount)}
                      </span>
                    </div>
                  )}
                  <div className="flex gap-6 text-sm font-black text-primary-sage pt-1">
                    <span>Total Bayar:</span>
                    <span>{formatCurrency(data.order.totalAmount)}</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Recent Approved Orders (when scanning staff master e-signature QR) */}
          {data.recentOrders && data.recentOrders.length > 0 && (
            <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-3">
              <h2 className="text-xs font-bold uppercase tracking-wider text-text-muted">
                {isEn ? "Recent Orders Signed With This E-Signature" : "Pesanan Terbaru yang Disahkan"}
              </h2>
              <div className="divide-y divide-border-subtle text-xs">
                {data.recentOrders.map((ord) => (
                  <div key={ord.id} className="py-2.5 flex items-center justify-between gap-2">
                    <div>
                      <p className="font-mono font-bold text-text-primary">{ord.orderNumber}</p>
                      <p className="text-[11px] text-text-muted">
                        {ord.recipientName} • {formatDate(ord.updatedAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <span className="font-bold text-primary-sage block">
                        {formatCurrency(ord.totalAmount)}
                      </span>
                      <span className="text-[10px] font-semibold text-text-muted">{ord.orderStatus}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function VerifySignaturePage() {
  return (
    <Suspense
      fallback={
        <div className="max-w-2xl mx-auto py-16 px-4 text-center text-sm text-text-muted">
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-primary-sage mb-2" />
          Memuat verifikasi...
        </div>
      }
    >
      <VerifySignatureContent />
    </Suspense>
  );
}
