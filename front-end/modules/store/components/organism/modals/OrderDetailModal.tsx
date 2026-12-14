"use client";

import React, { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { TijarahSheet } from "@/components/atom/tijarahSheet";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { OrderStatusBadge } from "../../molecules/OrderStatusBadge";
import { BiteshipTrackingCard } from "@/components/molecules/BiteshipTrackingCard";
import { ReceiptTemplate } from "../templates/ReceiptTemplate";
import type { StoreOrder } from "../../../types/store.types";
import { formatCurrency, formatDate } from "@/utils/formatters";
import { downloadReceiptElementPdf } from "../../../utils/receiptPdfPrint";
import { storeApi } from "../../../api/store.api";
import { showToast } from "@/utils/toast";
import apiClient from "@/lib/axios/client";
import { useQueryClient } from "@tanstack/react-query";
import {
  ShoppingBag,
  User,
  Phone,
  MapPin,
  CreditCard,
  Truck,
  FileText,
  Clock,
  Download,
  XCircle,
  PackageCheck,
  CheckCircle2,
  ShieldCheck,
} from "lucide-react";

export interface IOrderDetailModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: StoreOrder | null;
  onPrintReceipt?: (order: StoreOrder) => void;
  onShip?: (order: StoreOrder) => void;
  onConfirmReceived?: (orderId: string) => void;
  onComplete?: (orderId: string) => void;
  onReadyForPickup?: (orderId: string) => void;
  isActionLoading?: boolean;
}

export const OrderDetailModal: React.FC<IOrderDetailModalProps> = ({
  isOpen,
  onClose,
  order,
  onPrintReceipt,
  onShip,
  onConfirmReceived,
  onComplete,
  onReadyForPickup,
  isActionLoading = false,
}) => {
  const locale = useLocale();
  const isEn = locale === "en";
  const hiddenReceiptRef = useRef<HTMLDivElement | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isSimulatingBiteship, setIsSimulatingBiteship] = useState(false);
  const [lazyHsisItems, setLazyHsisItems] = useState<StoreOrder["items"] | null>(null);
  const [isLoadingHsisLines, setIsLoadingHsisLines] = useState(false);
  const queryClient = useQueryClient();

  useEffect(() => {
    setLazyHsisItems(null);
    if (!isOpen || !order) return;
    const isHsisOrder = String(order.orderNumber || "").startsWith("HSIS-");
    if (!isHsisOrder || (order.items && order.items.length > 0)) return;

    let active = true;
    setIsLoadingHsisLines(true);
    storeApi
      .syncHsisOrderLines(order.id)
      .then((res) => {
        if (!active) return;
        const mapped = (res.items || []).map((it: any) => ({
          id: String(it.id),
          productId: String(it.productId || ""),
          productName: String(it.productName || "Produk HSIS"),
          quantity: Number(it.qty ?? 1),
          price: Number(it.unitPrice ?? 0),
          points: Number(it.tpPoints ?? 0),
        }));
        setLazyHsisItems(mapped);
        void queryClient.invalidateQueries({ queryKey: ["store-orders"] });
      })
      .catch(() => {
        // Non-blocking: admin can still see order header
      })
      .finally(() => {
        if (active) setIsLoadingHsisLines(false);
      });

    return () => {
      active = false;
    };
  }, [isOpen, order?.id, order?.orderNumber, order?.items?.length, queryClient]);

  if (!order) return null;

  const displayItems = lazyHsisItems ?? order.items ?? [];

  const isBiteshipOrder =
    Boolean(order.biteshipOrderId) ||
    String(order.shippingMethod || order.courierName || "").startsWith("BITESHIP_");
  const isBiteshipDelivered =
    String(order.biteshipStatus || "").toLowerCase() === "delivered";
  const canOwnerConfirmReceived = !isBiteshipOrder || isBiteshipDelivered;

  const handleSimulateBiteship = async () => {
    setIsSimulatingBiteship(true);
    try {
      const res = await apiClient.post(`/shipping/orders/${order.id}/mock-status`, {});
      showToast.success(
        "Simulasi Biteship",
        res.data?.message || "Status pengiriman Biteship berhasil dimajukan."
      );
      await queryClient.invalidateQueries({ queryKey: ["store-orders"] });
    } catch (err: any) {
      showToast.error("Simulasi Gagal", err?.response?.data?.message || err?.message || "Gagal simulasi.");
    } finally {
      setIsSimulatingBiteship(false);
    }
  };

  const isPickupOrder = order.fulfillmentType === "PICKUP";
  const isUnpaid = order.paymentStatus === "UNPAID";
  const computedSubtotal =
    order.subtotal != null
      ? order.subtotal
      : displayItems.reduce((sum, item) => sum + item.quantity * item.price, 0);
  const shippingFee = order.shippingFee ?? 0;
  const discount = order.discount ?? 0;

  const handleDirectDownloadPdf = async () => {
    const node = hiddenReceiptRef.current;
    if (!node) {
      onPrintReceipt?.(order);
      return;
    }

    setIsDownloadingPdf(true);
    try {
      await downloadReceiptElementPdf(node, order.orderNumber);
      storeApi.triggerPrintOrder(order.id).catch(() => {});
      showToast.success(
        "Resi PDF Diunduh",
        `File resi-${order.orderNumber}.pdf berhasil diunduh langsung.`
      );
    } catch (err: any) {
      showToast.error("Gagal Unduh PDF", err?.message || "Gagal membuat PDF resi.");
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <TijarahSheet
      isOpen={isOpen}
      onClose={onClose}
      side="right"
      size="xl"
      title={`Rincian Pesanan #${order.orderNumber}`}
      description={`Dibuat pada ${formatDate(order.createdAt)} • Pelanggan: ${order.customerName}`}
      footer={
        <div className="flex items-center justify-between gap-2 w-full">
          <TijarahButton
            type="button"
            tijarahVariant="outline"
            size="sm"
            onClick={onClose}
            className="text-xs font-semibold"
          >
            Tutup
          </TijarahButton>
          <TijarahButton
            type="button"
            tijarahVariant="primary"
            size="sm"
            isLoading={isDownloadingPdf}
            onClick={handleDirectDownloadPdf}
            className="text-xs font-bold flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Download Resi (PDF)</span>
          </TijarahButton>
        </div>
      }
    >
      <div className="space-y-4">
        {/* Status & Quick Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 p-3.5 rounded-xl bg-canvas border border-border-subtle">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold text-text-muted">Status Pesanan:</span>
            <OrderStatusBadge status={order.status} />
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {(order.status === "PAID" || order.status === "PROCESSING") && !isPickupOrder && !isUnpaid && onShip && (
              <TijarahButton
                type="button"
                tijarahVariant="primary"
                size="sm"
                isLoading={isActionLoading}
                onClick={() => onShip(order)}
                className="text-xs px-3 h-8 font-bold flex items-center gap-1"
              >
                <Truck className="w-3.5 h-3.5" />
                <span>Kirim Barang</span>
              </TijarahButton>
            )}

            {(order.status === "PAID" || order.status === "PROCESSING") && isPickupOrder && !isUnpaid && onReadyForPickup && (
              <TijarahButton
                type="button"
                tijarahVariant="success"
                size="sm"
                isLoading={isActionLoading}
                onClick={() => onReadyForPickup(order.id)}
                className="text-xs px-3 h-8 font-bold flex items-center gap-1"
              >
                <PackageCheck className="w-3.5 h-3.5" />
                <span>Siap Diambil</span>
              </TijarahButton>
            )}

            {order.status === "SHIPPED" && onConfirmReceived && !isPickupOrder && (
              <>
                <TijarahButton
                  type="button"
                  tijarahVariant="success"
                  size="sm"
                  isDisabled={!canOwnerConfirmReceived}
                  isLoading={isActionLoading}
                  onClick={() => canOwnerConfirmReceived && onConfirmReceived(order.id)}
                  className="text-xs px-3 h-8 font-bold flex items-center gap-1"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>
                    {canOwnerConfirmReceived
                      ? isEn
                        ? "Confirm Received"
                        : "Konfirmasi Diterima"
                      : isEn
                        ? "Awaiting Courier Delivered"
                        : "Menunggu Kurir Delivered"}
                  </span>
                </TijarahButton>

                {process.env.NODE_ENV !== "production" && isBiteshipOrder && (
                  <TijarahButton
                    type="button"
                    tijarahVariant="secondary"
                    size="sm"
                    isLoading={isSimulatingBiteship}
                    onClick={handleSimulateBiteship}
                    className="text-xs px-3 h-8 font-bold flex items-center gap-1"
                  >
                    <Truck className="w-3.5 h-3.5 text-primary-sage" />
                    <span>{isEn ? "Simulate Biteship Update" : "Simulasi Update Biteship"}</span>
                  </TijarahButton>
                )}
              </>
            )}

            {(order.status === "READY_FOR_PICKUP" || order.status === "DELIVERED") && onComplete && (
              <TijarahButton
                type="button"
                tijarahVariant="primary"
                size="sm"
                isLoading={isActionLoading}
                onClick={() => onComplete(order.id)}
                className="text-xs px-3 h-8 font-bold flex items-center gap-1"
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Selesaikan Pesanan</span>
              </TijarahButton>
            )}
          </div>
        </div>

        {/* Alasan Penolakan / Pembatalan */}
        {(order.rejectionReason || order.cancellationReason) && (
          <div className="p-3 rounded-xl bg-status-danger/10 border border-status-danger/30 text-xs flex items-start gap-2">
            <XCircle className="w-4 h-4 text-status-danger shrink-0 mt-0.5" />
            <div>
              <span className="font-bold text-status-danger block">
                {order.rejectionReason ? "Alasan Penolakan:" : "Alasan Pembatalan:"}
              </span>
              <p className="text-text-primary mt-0.5">
                {order.rejectionReason || order.cancellationReason}
              </p>
            </div>
          </div>
        )}

        {/* Informasi Pelanggan & Pengiriman */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="p-3.5 rounded-xl bg-canvas border border-border-subtle space-y-2">
            <span className="font-bold flex items-center gap-1.5 uppercase text-[10px] tracking-wider text-text-muted">
              <User className="w-3.5 h-3.5 text-primary-sage" />
              Informasi Pelanggan
            </span>
            <div className="space-y-1">
              <p className="font-bold text-sm text-text-primary">{order.customerName}</p>
              <p className="text-text-muted flex items-center gap-1.5">
                <Phone className="w-3 h-3" />
                {order.customerPhone || "Tanpa Nomor Telepon"}
              </p>
              <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary-sage/15 text-primary-sage border border-primary-sage/20">
                Tipe: {order.customerType || "KONSUMEN"}
              </span>
            </div>
          </div>

          <div className="p-3.5 rounded-xl bg-canvas border border-border-subtle space-y-2">
            <span className="font-bold flex items-center gap-1.5 uppercase text-[10px] tracking-wider text-text-muted">
              <Truck className="w-3.5 h-3.5 text-primary-sage" />
              {isPickupOrder ? "Metode Pengambilan" : "Pengiriman & Alamat Tujuan"}
            </span>
            <div className="space-y-1.5">
              <p className="font-semibold text-text-primary">
                {isPickupOrder
                  ? "Ambil di Outlet (Pickup)"
                  : order.courierName || order.shippingMethod || "Pengiriman Kurir"}
              </p>
              <p className="text-text-muted flex items-start gap-1.5 leading-relaxed">
                <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5 text-primary-sage" />
                <span>
                  {isPickupOrder
                    ? "Pickup di Outlet BC HNI 3 Bukittinggi"
                    : order.shippingAddress || "Alamat pengiriman belum tercatat"}
                </span>
              </p>
              {order.trackingNumber && (
                <div className="pt-0.5">
                  <span className="font-mono text-[11px] font-bold text-primary-sage bg-primary-sage/15 px-2 py-0.5 rounded-md border border-primary-sage/25">
                    Resi: {order.courierName ? `${order.courierName} - ` : ""}
                    {order.trackingNumber}
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Pelacakan Biteship Real-time */}
        {!isPickupOrder &&
          (order.biteshipOrderId || order.biteshipStatus || order.trackingNumber) && (
            <BiteshipTrackingCard
              courierName={order.courierName || order.shippingMethod}
              trackingNumber={order.trackingNumber}
              biteshipOrderId={order.biteshipOrderId}
              biteshipStatus={order.biteshipStatus}
              biteshipTrackingUrl={order.biteshipTrackingUrl}
              biteshipPrice={order.biteshipPrice}
              estimatedShippingCost={order.shippingFee}
              biteshipHistory={order.biteshipHistory}
            />
          )}

        {/* Rincian Produk Pesanan (Tabel) */}
        <div className="border border-border-subtle rounded-xl overflow-hidden bg-surface">
          <div className="px-4 py-2.5 bg-canvas/80 border-b border-border-subtle flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-xs text-text-primary flex items-center gap-1.5">
              <ShoppingBag className="w-3.5 h-3.5 text-primary-sage" />
              Daftar Produk ({displayItems.length} Item)
              {isLoadingHsisLines && (
                <span className="text-[10px] text-primary-sage font-normal">(Memuat detail HSIS...)</span>
              )}
            </span>
            {order.printStatus && (
              <span className="text-[10px] font-semibold text-text-muted">
                Cetak Resi: {order.printStatus === "PRINTED" ? "Sudah Dicetak" : order.printStatus === "QUEUED" ? "Dalam Antrean" : "Belum Dicetak"}
              </span>
            )}
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[440px] text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-border-subtle bg-canvas/40 text-text-muted uppercase text-[10px] font-bold">
                  <th className="py-2 px-3">Produk</th>
                  <th className="py-2 px-3 text-center">Qty</th>
                  <th className="py-2 px-3 text-right">Harga</th>
                  <th className="py-2 px-3 text-right">Poin TP</th>
                  <th className="py-2 px-3 text-right">Subtotal</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-subtle">
                {displayItems.map((line, idx) => (
                  <tr key={idx} className="hover:bg-canvas/30 transition-colors">
                    <td className="py-2.5 px-3 font-semibold text-text-primary">{line.productName}</td>
                    <td className="py-2.5 px-3 text-center font-bold text-text-primary">{line.quantity}</td>
                    <td className="py-2.5 px-3 text-right text-text-muted">{formatCurrency(line.price)}</td>
                    <td className="py-2.5 px-3 text-right text-status-success font-bold">
                      +{line.points ? line.points * line.quantity : 0} TP
                    </td>
                    <td className="py-2.5 px-3 text-right font-bold text-text-primary">
                      {formatCurrency(line.quantity * line.price)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Rincian Pembayaran Lengkap */}
          <div className="p-4 bg-canvas/60 border-t border-border-subtle grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <span className="text-text-muted flex items-center gap-1.5">
                <CreditCard className="w-3.5 h-3.5" />
                Metode: <strong className="text-text-primary">{order.paymentMethod}</strong>
              </span>
              <span className="text-[11px] text-text-muted block">
                Status Bayar:{" "}
                <strong
                  className={order.paymentStatus === "PAID" ? "text-status-success" : "text-status-warning"}
                >
                  {order.paymentStatus === "PAID" ? "LUNAS" : order.paymentStatus || "UNPAID"}
                </strong>
              </span>
              {order.actedByName && (
                <span className="text-[11px] text-text-muted flex items-center gap-1 pt-0.5">
                  <ShieldCheck className="w-3.5 h-3.5 text-primary-sage" />
                  Diproses oleh: <strong className="text-text-primary">{order.actedByName}</strong>
                </span>
              )}
            </div>

            <div className="space-y-1 sm:text-right">
              <div className="flex justify-between sm:justify-end gap-4 text-[11px] text-text-muted">
                <span>Subtotal Produk:</span>
                <span className="font-semibold text-text-primary">{formatCurrency(computedSubtotal)}</span>
              </div>
              {!isPickupOrder && (
                <div className="flex justify-between sm:justify-end gap-4 text-[11px] text-text-muted">
                  <span>Ongkos Kirim:</span>
                  <span className="font-semibold text-text-primary">{formatCurrency(shippingFee)}</span>
                </div>
              )}
              {discount > 0 && (
                <div className="flex justify-between sm:justify-end gap-4 text-[11px] text-status-success">
                  <span>Diskon / Voucher:</span>
                  <span className="font-semibold">-{formatCurrency(discount)}</span>
                </div>
              )}
              <div className="flex justify-between sm:justify-end gap-4 pt-1 border-t border-border-subtle">
                <span className="font-bold text-text-primary">Total Tagihan:</span>
                <span className="text-base font-black text-primary-sage">
                  {formatCurrency(order.totalAmount)}
                </span>
              </div>
              {order.totalPoints ? (
                <span className="text-[10px] text-status-success font-bold block">
                  +{order.totalPoints} Poin TP HNI
                </span>
              ) : null}
            </div>
          </div>
        </div>

        {/* Catatan Khusus */}
        {order.notes && (
          <div className="p-3 rounded-xl bg-canvas border border-border-subtle text-xs space-y-1">
            <span className="font-bold text-text-primary flex items-center gap-1.5 text-[11px]">
              <FileText className="w-3.5 h-3.5 text-primary-sage" />
              Catatan Pesanan:
            </span>
            <p className="text-text-muted italic">{order.notes}</p>
          </div>
        )}

        {/* Timeline Perubahan Status */}
        {order.timeline && order.timeline.length > 0 && (
          <div className="p-3.5 rounded-xl bg-canvas border border-border-subtle space-y-2">
            <span className="font-bold flex items-center gap-1.5 uppercase text-[10px] tracking-wider text-text-muted">
              <Clock className="w-3.5 h-3.5 text-primary-sage" />
              Histori Alur Status Pesanan
            </span>
            <div className="space-y-2 relative pl-4 border-l-2 border-primary-sage/30 mt-1">
              {order.timeline.map((evt, idx) => (
                <div key={idx} className="relative text-xs">
                  <span className="absolute -left-[21px] top-1 w-2.5 h-2.5 rounded-full bg-primary-sage border-2 border-surface" />
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-text-primary">{evt.status}</span>
                    <span className="text-[10px] text-text-muted">{formatDate(evt.timestamp)}</span>
                  </div>
                  <p className="text-text-muted text-[11px] mt-0.5 leading-snug">{evt.note}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Hidden off-screen template for direct 1-click PDF download (no stacked modal) */}
      <div
        ref={hiddenReceiptRef}
        aria-hidden="true"
        className="fixed -left-[9999px] top-0 pointer-events-none"
      >
        <ReceiptTemplate order={order} />
      </div>
    </TijarahSheet>
  );
};

export default OrderDetailModal;
