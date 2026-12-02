"use client";

import React, { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { TijarahModal } from "@/components/atom/tijarahModal";
import { TijarahInput } from "@/components/atom/tijarahInput";
import { TijarahSelect } from "@/components/atom/tijarahSelect";
import { StoreOrder, ShipOrderPayload } from "../../../types/store.types";
import { formatCurrency } from "@/utils/formatters";
import apiClient from "@/lib/axios/client";
import { showToast } from "@/utils/toast";
import { useQueryClient } from "@tanstack/react-query";

interface ShipOrderModalProps {
  isOpen: boolean;
  onClose: () => void;
  order: StoreOrder | null;
  onConfirmShip: (orderId: string, payload: ShipOrderPayload) => Promise<void>;
  isLoading: boolean;
}

export const ShipOrderModal: React.FC<ShipOrderModalProps> = ({
  isOpen,
  onClose,
  order,
  onConfirmShip,
  isLoading,
}) => {
  const locale = useLocale();
  const isEn = locale === "en";
  const queryClient = useQueryClient();
  const [shipMode, setShipMode] = useState<"MANUAL" | "BITESHIP">("MANUAL");
  const [courierName, setCourierName] = useState("J&T Express");
  const [trackingNumber, setTrackingNumber] = useState("");
  const [biteshipCompany, setBiteshipCompany] = useState("jne");
  const [biteshipService, setBiteshipService] = useState("reg");
  const [notes, setNotes] = useState("");
  const [isBiteshipSubmitting, setIsBiteshipSubmitting] = useState(false);

  const isTravelOrder = Boolean(
    order &&
      (String(order.shippingAddress || "").includes("[Pool Tujuan:") ||
        /TRV_|TRAVEL|BINTER|BSW|SINARMAS/i.test(String(order.shippingMethod || order.courierName || "")))
  );

  const isBiteshipOrder = Boolean(
    order &&
      !isTravelOrder &&
      (String(order.shippingMethod || order.courierName || "").startsWith("BITESHIP_") ||
        /JNE|J&T|JNT|SICEPAT|POS|ANTERAJA|NINJA|LION|PAXEL|GOSEND|GRAB|TIKI/i.test(
          String(order.shippingMethod || order.courierName || "")
        ))
  );

  useEffect(() => {
    if (!order || !isOpen) return;
    if (isTravelOrder) {
      setShipMode("MANUAL");
      setCourierName(order.courierName || order.shippingMethod || "Travel Langganan BC");
    } else if (isBiteshipOrder) {
      setShipMode("BITESHIP");
      const rawCode = String(order.shippingMethod || order.courierName || "");
      if (rawCode.startsWith("BITESHIP_")) {
        const parts = rawCode.split("_");
        if (parts[1]) setBiteshipCompany(parts[1].toLowerCase());
        if (parts[2]) setBiteshipService(parts.slice(2).join("_").toLowerCase());
      }
    } else {
      setShipMode("MANUAL");
    }
  }, [order, isOpen, isTravelOrder, isBiteshipOrder]);

  if (!order) return null;

  const handleConfirm = async () => {
    if (shipMode === "BITESHIP") {
      setIsBiteshipSubmitting(true);
      try {
        const res = await apiClient.post(`/orders/${order.id}/ship`, {
          useBiteship: true,
          courierCompany: biteshipCompany,
          courierType: biteshipService,
          notes: notes.trim(),
        });
        const waybill = res.data?.data?.waybillId || res.data?.data?.trackingNumber || "";
        showToast.success(
          "Resi Biteship Dibuat",
          waybill ? `Nomor Resi: ${waybill}` : "Request pickup Biteship berhasil dikirim."
        );
        await queryClient.invalidateQueries({ queryKey: ["store-orders"] });
        setNotes("");
        onClose();
      } catch (err: any) {
        showToast.error(
          "Gagal Request Biteship",
          err?.response?.data?.message || err?.message || "Periksa konfigurasi Biteship."
        );
      } finally {
        setIsBiteshipSubmitting(false);
      }
      return;
    }

    if (!trackingNumber.trim()) return;
    await onConfirmShip(order.id, {
      courierName: courierName.trim() || "Kurir Toko",
      trackingNumber: trackingNumber.trim(),
      notes: notes.trim(),
    });
    setTrackingNumber("");
    setNotes("");
    onClose();
  };

  return (
    <TijarahModal
      isOpen={isOpen}
      onClose={onClose}
      title={isEn ? "Confirm Shipment & Waybill" : "Konfirmasi Pengiriman & Input Resi"}
      description={
        isEn
          ? `Pack and ship order ${order.orderNumber} for ${order.customerName} (${formatCurrency(order.totalAmount)}).`
          : `Kemas dan kirimkan pesanan ${order.orderNumber} untuk ${order.customerName} (${formatCurrency(order.totalAmount)}).`
      }
      confirmText={
        shipMode === "BITESHIP"
          ? isEn
            ? "Pack & Ship via Biteship"
            : "Kemas & Kirim via Biteship"
          : isEn
            ? "Ship Now"
            : "Kirimkan Sekarang"
      }
      confirmVariant="primary"
      isConfirmLoading={isLoading || isBiteshipSubmitting}
      onConfirm={handleConfirm}
      showCancelButton
      cancelText={isEn ? "Cancel" : "Batal"}
      maxWidth="2xl"
    >
      <div className="space-y-4 pt-2">
        <div className="p-3 bg-canvas border border-border-subtle rounded-xl text-xs space-y-1">
          <div className="flex justify-between font-bold text-text-primary">
            <span>Tujuan Pengiriman:</span>
            <span>{order.shippingMethod || "Pengiriman Standar"}</span>
          </div>
          <p className="text-text-muted">{order.shippingAddress || "Alamat tercatat di pesanan"}</p>
          {isTravelOrder && (
            <p className="text-[11px] font-semibold text-primary-sage pt-1">
              Mode Pool Drop-Off: Antar paket ke pool travel/minibus di Bukittinggi, lalu catat nomor resi loket / plat kendaraan / kontak sopir.
            </p>
          )}
        </div>

        {/* Mode Selector: Otomatis mendeteksi Travel vs Biteship & mengunci tab yang tidak sesuai */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-xl bg-canvas border border-border-subtle text-xs font-bold">
          <button
            type="button"
            disabled={isBiteshipOrder}
            onClick={() => !isBiteshipOrder && setShipMode("MANUAL")}
            className={`py-2 px-3 rounded-lg transition-colors ${
              isBiteshipOrder
                ? "opacity-45 cursor-not-allowed text-text-muted"
                : shipMode === "MANUAL"
                  ? "bg-primary-sage text-white cursor-pointer"
                  : "text-text-muted hover:text-text-primary cursor-pointer"
            }`}
          >
            Resi Manual / Travel Pool
          </button>
          <button
            type="button"
            disabled={isTravelOrder}
            onClick={() => !isTravelOrder && setShipMode("BITESHIP")}
            className={`py-2 px-3 rounded-lg transition-colors ${
              isTravelOrder
                ? "opacity-45 cursor-not-allowed text-text-muted"
                : shipMode === "BITESHIP"
                  ? "bg-primary-sage text-white cursor-pointer"
                  : "text-text-muted hover:text-text-primary cursor-pointer"
            }`}
          >
            Otomatis Biteship API
          </button>
        </div>

        {shipMode === "BITESHIP" ? (
          <div className="p-3.5 rounded-xl bg-primary-sage/8 border border-primary-sage/25 text-xs space-y-1.5">
            <p className="font-bold text-text-primary">
              {isEn
                ? "Biteship Courier Automatically Set from Customer Checkout"
                : "Kurir Biteship Otomatis Sesuai Pilihan Pelanggan"}
            </p>
            <p className="text-text-muted">
              {isEn ? "Service:" : "Layanan:"}{" "}
              <strong className="font-mono text-text-primary">
                {order.courierName || order.shippingMethod || `${biteshipCompany.toUpperCase()} (${biteshipService.toUpperCase()})`}
              </strong>
            </p>
            <p className="text-[11px] text-text-muted">
              {isEn
                ? "No need to re-select courier. Prepare the package and click confirm to generate the waybill and request Biteship pickup automatically."
                : "Anda tidak perlu memilih ulang kurir. Pastikan paket sudah dikemas, lalu klik tombol konfirmasi untuk membuat resi & memanggil kurir Biteship secara otomatis."}
            </p>
          </div>
        ) : (
          <>
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-text-primary">Nama Ekspedisi / Travel / Kurir</label>
              <TijarahInput
                value={courierName}
                onChange={(e) => setCourierName(e.target.value)}
                placeholder="Travel Binter / BSW / Sinarmas / J&T"
                className="w-full text-xs"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-bold text-text-primary">Nomor Resi / Plat / Kontak Sopir*</label>
              <TijarahInput
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="Contoh: BINTER-BA1234XY atau JNT-991829402"
                className="w-full text-xs font-mono font-bold"
                required
              />
            </div>
          </>
        )}

        <div className="space-y-1.5">
          <label className="text-xs font-bold text-text-primary">Catatan Pengiriman (Opsional)</label>
          <TijarahInput
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Catatan untuk kurir atau penerima..."
            className="w-full text-xs"
          />
        </div>
      </div>
    </TijarahModal>
  );
};

export default ShipOrderModal;
