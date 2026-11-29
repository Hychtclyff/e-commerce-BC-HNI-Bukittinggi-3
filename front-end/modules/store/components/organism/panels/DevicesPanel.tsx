"use client";

import React, { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { StoreDevice, StoreOrder } from "../../../types/store.types";
import type { DevicePayload } from "../../../api/store.api";
import { DeviceFormModal } from "../modals/DeviceFormModal";
import { DeleteConfirmModal } from "../modals/DeleteConfirmModal";
import { DeviceStatusBadge } from "../../atom/DeviceStatusBadge";
import { OrderStatusBadge } from "../../molecules/OrderStatusBadge";
import { ReceiptTemplate } from "../templates/ReceiptTemplate";
import {
  downloadReceiptElementPdf,
  printReceiptElementInIframe,
} from "../../../utils/receiptPdfPrint";
import { formatCurrency, formatDate } from "@/utils/formatters";
import { TijarahCard } from "@/components/atom/tijarahCard";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { TijarahBadge } from "@/components/atom/tijarahBadge";
import { showToast } from "@/utils/toast";
import { storeApi } from "@/modules/store/api/store.api";
import {
  Printer,
  Plus,
  Edit2,
  Trash2,
  AlertTriangle,
  Wifi,
  ScanBarcode,
  Activity,
  Download,
  RefreshCw,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";

export interface IDevicesPanelProps {
  devices: StoreDevice[];
  isLoading: boolean;
  onRefresh: () => void;
  onCreateDevice?: (payload: DevicePayload) => Promise<any>;
  onUpdateDevice?: (params: { id: string; payload: DevicePayload }) => Promise<any>;
  onDeleteDevice?: (id: string) => Promise<any>;
  isSaving?: boolean;
  isDeleting?: boolean;
}

export const DevicesPanel: React.FC<IDevicesPanelProps> = ({
  devices,
  onRefresh,
  onCreateDevice,
  onUpdateDevice,
  onDeleteDevice,
  isSaving = false,
  isDeleting = false,
}) => {
  const t = useTranslations("storeErp.devices");
  const locale = useLocale();
  const isEn = locale === "en";

  const [activeSubTab, setActiveSubTab] = useState<"devices" | "print-queue">("devices");
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [selectedDeviceForEdit, setSelectedDeviceForEdit] = useState<StoreDevice | null>(null);
  const [selectedDeviceForDelete, setSelectedDeviceForDelete] = useState<StoreDevice | null>(null);
  const [testingDeviceId, setTestingDeviceId] = useState<string | null>(null);
  const [printingOrderId, setPrintingOrderId] = useState<string | null>(null);
  const [activePrintOrder, setActivePrintOrder] = useState<StoreOrder | null>(null);
  const hiddenQueueReceiptRef = useRef<HTMLDivElement | null>(null);
  const queryClient = useQueryClient();

  const {
    data: allOrders = [],
    isLoading: isQueueLoading,
    refetch: refetchQueue,
  } = useQuery<StoreOrder[]>({
    queryKey: ["store-orders-print-queue"],
    queryFn: () => storeApi.getOrders(),
    staleTime: 30 * 1000,
  });

  const printQueueOrders = allOrders.filter(
    (o) =>
      o.printStatus !== "PRINTED" &&
      (o.printStatus === "QUEUED" ||
        ["PAID", "PROCESSING", "READY_FOR_PICKUP", "SHIPPED", "DELIVERED"].includes(o.status))
  );

  const handleQueuePrintAction = async (order: StoreOrder, mode: "print" | "pdf") => {
    setPrintingOrderId(order.id);
    setActivePrintOrder(order);
    setTimeout(async () => {
      try {
        const node = hiddenQueueReceiptRef.current;
        if (!node) {
          throw new Error("Template resi belum siap.");
        }
        if (mode === "pdf") {
          await downloadReceiptElementPdf(node, order.orderNumber);
          showToast.success("PDF Resi Diunduh", `resi-${order.orderNumber}.pdf berhasil diunduh.`);
        } else {
          printReceiptElementInIframe(node, order.orderNumber);
        }
        await storeApi.triggerPrintOrder(order.id).catch(() => {});
        await queryClient.invalidateQueries({ queryKey: ["store-orders-print-queue"] });
      } catch (err: any) {
        showToast.error("Gagal Memproses Resi", err?.message || "Coba lagi beberapa saat.");
      } finally {
        setPrintingOrderId(null);
      }
    }, 80);
  };

  const [realtimeStatuses, setRealtimeStatuses] = useState<
    Record<string, { status: "ONLINE" | "OFFLINE" | "TIMEOUT"; latencyMs?: number; lastPing?: string }>
  >({});
  const [isPingingAll, setIsPingingAll] = useState(false);

  const handleOpenCreate = () => {
    setSelectedDeviceForEdit(null);
    setIsFormOpen(true);
  };

  const handleOpenEdit = (device: StoreDevice) => {
    setSelectedDeviceForEdit(device);
    setIsFormOpen(true);
  };

  const handleSubmitForm = async (payload: DevicePayload) => {
    if (selectedDeviceForEdit && onUpdateDevice) {
      await onUpdateDevice({ id: selectedDeviceForEdit.id, payload });
    } else if (onCreateDevice) {
      await onCreateDevice(payload);
    }
    onRefresh();
  };

  const handleConfirmDelete = async () => {
    if (!selectedDeviceForDelete || !onDeleteDevice) return;
    await onDeleteDevice(selectedDeviceForDelete.id);
    setSelectedDeviceForDelete(null);
    onRefresh();
  };

  const handlePingSingle = async (device: StoreDevice) => {
    setTestingDeviceId(device.id);
    try {
      const res = await storeApi.pingDevice(device.id);
      setRealtimeStatuses((prev) => ({
        ...prev,
        [device.id]: {
          status: res.status,
          latencyMs: res.latencyMs,
          lastPing: res.lastPing,
        },
      }));
      if (res.status === "ONLINE") {
        showToast.success(
          isEn ? "Device Connected" : "Perangkat Terhubung",
          isEn
            ? `${device.name} responded with ${res.latencyMs || 0}ms latency.`
            : `${device.name} merespons dengan latency ${res.latencyMs || 0}ms.`
        );
      } else {
        showToast.error(
          isEn ? "Device Unreachable" : "Perangkat Tidak Terhubung",
          isEn
            ? `${device.name} status: ${res.status}. Check LAN cable or printer power.`
            : `${device.name} status: ${res.status}. Periksa kabel LAN atau daya printer.`
        );
      }
    } catch (err: any) {
      showToast.error(
        isEn ? "Ping Failed" : "Ping Gagal",
        err?.message || (isEn ? "Unable to reach device." : "Tidak dapat menghubungi perangkat.")
      );
    } finally {
      setTestingDeviceId(null);
    }
  };

  const handlePingAll = async () => {
    setIsPingingAll(true);
    try {
      const res = await storeApi.checkDevicesStatus();
      const newMap: Record<string, any> = {};
      (res.devices || []).forEach((d: any) => {
        newMap[d.id] = { status: d.status, latencyMs: d.latencyMs, lastPing: d.lastPing };
      });
      setRealtimeStatuses(newMap);
      showToast.success(
        isEn ? "Status Check Complete" : "Pengecekan Selesai",
        isEn
          ? `${res.onlineCount} of ${res.total} POS devices are online & ready.`
          : `${res.onlineCount} dari ${res.total} perangkat POS online & siap digunakan.`
      );
    } catch (err: any) {
      showToast.error(
        isEn ? "Failed" : "Gagal",
        err?.message || (isEn ? "Failed to check POS device status." : "Gagal memeriksa status perangkat POS.")
      );
    } finally {
      setIsPingingAll(false);
    }
  };

  const handleTestPrint = (device: StoreDevice) => {
    const printWin = window.open("", "_blank", "width=360,height=480");
    if (!printWin) {
      showToast.error(
        isEn ? "Popup Blocked" : "Popup Diblokir",
        isEn
          ? "Please allow browser popups to run a test print."
          : "Izinkan popup browser untuk menjalankan cetak uji struk."
      );
      return;
    }
    const now = new Date().toLocaleString(isEn ? "en-US" : "id-ID");
    printWin.document.write(`
      <!doctype html>
      <html>
        <head>
          <title>Test Print - ${device.name}</title>
          <style>
            body { font-family: monospace; font-size: 12px; padding: 12px; width: 280px; margin: 0 auto; color: #111; }
            .center { text-align: center; }
            .line { border-top: 1px dashed #333; margin: 8px 0; }
            .row { display: flex; justify-content: space-between; margin: 3px 0; }
          </style>
        </head>
        <body>
          <div class="center">
            <strong>TIJARAH BC 3 BUKITTINGGI</strong><br/>
            <span>${isEn ? "POS PRINTER TEST PAGE" : "UJI CETAK PRINTER KASIR"}</span>
          </div>
          <div class="line"></div>
          <div class="row"><span>Device:</span><strong>${device.name}</strong></div>
          <div class="row"><span>Type:</span><span>${device.type}</span></div>
          <div class="row"><span>Connection:</span><span>${device.ip ? `${device.ip}:${device.port || 9100}` : "USB / Local"}</span></div>
          <div class="row"><span>Location:</span><span>${device.location || "-"}</span></div>
          <div class="row"><span>Time:</span><span>${now}</span></div>
          <div class="line"></div>
          <div class="center">${isEn ? "Print test successful." : "Cetak uji berhasil."}</div>
        </body>
      </html>
    `);
    printWin.document.close();
    printWin.focus();
    printWin.print();
  };

  return (
    <div className="flex flex-col gap-6 w-full">
      {/* Header Panel */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h2 className="text-xl font-black text-text-primary tracking-tight">{t("title")}</h2>
            <TijarahBadge tijarahVariant="primary" className="text-[10px] font-bold">
              TCP Ping &amp; Browser Print
            </TijarahBadge>
          </div>
          <p className="text-xs text-text-muted mt-0.5">{t("subtitle")}</p>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {activeSubTab === "devices" ? (
            <>
              <TijarahButton
                type="button"
                heroVariant="outline"
                size="sm"
                onClick={handlePingAll}
                isLoading={isPingingAll}
                className="text-xs font-semibold flex items-center gap-1.5"
              >
                <Activity className="w-3.5 h-3.5 text-primary-sage" />
                <span>{isEn ? "Ping All POS" : "Ping Realtime Semua POS"}</span>
              </TijarahButton>

              <TijarahButton
                type="button"
                tijarahVariant="primary"
                size="sm"
                onClick={handleOpenCreate}
                className="text-xs px-3.5 h-9 font-bold flex items-center gap-1.5 shadow-sm"
              >
                <Plus className="w-4 h-4" />
                <span>{isEn ? "Add Device" : "Tambah Perangkat"}</span>
              </TijarahButton>
            </>
          ) : (
            <TijarahButton
              type="button"
              heroVariant="outline"
              size="sm"
              onClick={() => refetchQueue()}
              isLoading={isQueueLoading}
              className="text-xs font-semibold flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5 text-primary-sage" />
              <span>{isEn ? "Refresh Queue" : "Refresh Antrean"}</span>
            </TijarahButton>
          )}
        </div>
      </div>

      {/* Tabs Perangkat POS & Antrean Cetak */}
      <div className="flex items-center gap-2 border-b border-border-subtle pb-2">
        <button
          type="button"
          onClick={() => setActiveSubTab("devices")}
          className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
            activeSubTab === "devices"
              ? "bg-primary-sage text-white shadow-sm"
              : "text-text-muted hover:text-text-primary hover:bg-canvas"
          }`}
        >
          <Printer className="w-3.5 h-3.5" />
          <span>{isEn ? "POS Devices" : "Perangkat POS"}</span>
          <span className="px-1.5 py-0.5 rounded-full text-[10px] bg-black/15">
            {devices.length}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSubTab("print-queue")}
          className={`px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
            activeSubTab === "print-queue"
              ? "bg-primary-sage text-white shadow-sm"
              : "text-text-muted hover:text-text-primary hover:bg-canvas"
          }`}
        >
          <ScanBarcode className="w-3.5 h-3.5" />
          <span>{isEn ? "Print Queue" : "Antrian Cetak"}</span>
          <span
            className={`px-1.5 py-0.5 rounded-full text-[10px] ${
              printQueueOrders.length > 0
                ? "bg-status-warning/20 text-status-warning font-black"
                : "bg-black/15"
            }`}
          >
            {printQueueOrders.length}
          </span>
        </button>
      </div>

      {activeSubTab === "print-queue" ? (
        <TijarahCard tijarahVariant="default" className="p-0 overflow-hidden">
          {isQueueLoading ? (
            <div className="p-8 text-center text-xs text-text-muted">
              Memuat antrean cetak resi...
            </div>
          ) : printQueueOrders.length === 0 ? (
            <div className="p-10 text-center space-y-2">
              <Printer className="w-8 h-8 mx-auto text-text-muted opacity-50" />
              <p className="text-sm font-bold text-text-primary">
                {isEn ? "No orders in print queue" : "Tidak ada antrean cetak saat ini"}
              </p>
              <p className="text-xs text-text-muted">
                Pesanan yang baru dibayar atau diproses akan muncul di sini hingga resinya dicetak.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-border-subtle bg-canvas/60 text-text-muted uppercase text-[10px] font-bold">
                    <th className="py-3 px-4">Order</th>
                    <th className="py-3 px-4">Pelanggan</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Total</th>
                    <th className="py-3 px-4 text-right">Aksi Cetak</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-subtle">
                  {printQueueOrders.map((ord) => (
                    <tr key={ord.id} className="hover:bg-canvas/40 transition-colors">
                      <td className="py-3 px-4">
                        <p className="font-mono font-bold text-text-primary">{ord.orderNumber}</p>
                        <p className="text-[10px] text-text-muted">{formatDate(ord.createdAt)}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-text-primary">{ord.customerName}</p>
                        <p className="text-[10px] text-text-muted">
                          {ord.fulfillmentType === "PICKUP" ? "Ambil di Toko" : ord.courierName || "Delivery"}
                        </p>
                      </td>
                      <td className="py-3 px-4">
                        <OrderStatusBadge status={ord.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-bold text-primary-sage tabular-nums">
                        {formatCurrency(ord.totalAmount)}
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1.5">
                          <TijarahButton
                            type="button"
                            size="sm"
                            tijarahVariant="outline"
                            isLoading={printingOrderId === ord.id}
                            onClick={() => handleQueuePrintAction(ord, "pdf")}
                            className="text-[11px] h-7 px-2.5 font-semibold flex items-center gap-1"
                          >
                            <Download className="w-3 h-3" />
                            <span>PDF</span>
                          </TijarahButton>
                          <TijarahButton
                            type="button"
                            size="sm"
                            tijarahVariant="primary"
                            isLoading={printingOrderId === ord.id}
                            onClick={() => handleQueuePrintAction(ord, "print")}
                            className="text-[11px] h-7 px-2.5 font-bold flex items-center gap-1"
                          >
                            <Printer className="w-3 h-3" />
                            <span>Cetak</span>
                          </TijarahButton>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TijarahCard>
      ) : (
        <>
      {/* Grid Perangkat Toko */}
      {devices.length === 0 ? (
        <TijarahCard
          tijarahVariant="default"
          className="p-8 border border-border-subtle rounded-2xl text-center space-y-2"
        >
          <Printer className="w-8 h-8 text-text-muted mx-auto" />
          <p className="text-sm font-bold text-text-primary">
            {isEn ? "No POS devices registered" : "Belum ada perangkat POS terdaftar"}
          </p>
          <p className="text-xs text-text-muted">
            {isEn
              ? "Add a thermal printer, invoice printer, or barcode scanner to get started."
              : "Tambahkan printer thermal, printer faktur, atau barcode scanner untuk memulai."}
          </p>
        </TijarahCard>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {devices.map((dev) => {
            const activeStatus =
              testingDeviceId === dev.id
                ? "CHECKING"
                : (realtimeStatuses[dev.id]?.status as any) || (dev.status as any) || "OFFLINE";

            return (
              <TijarahCard
                key={dev.id}
                tijarahVariant="default"
                className="p-5 border border-border-subtle mac-glass mac-shadow rounded-2xl flex flex-col justify-between gap-4"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-canvas border border-border-subtle flex items-center justify-center text-primary-sage shrink-0">
                        {dev.type === "Scanner" ? (
                          <ScanBarcode className="w-5 h-5" />
                        ) : (
                          <Printer className="w-5 h-5" />
                        )}
                      </div>
                      <div>
                        <h4 className="text-sm font-bold text-text-primary leading-tight">
                          {dev.name}
                        </h4>
                        <span className="text-[11px] text-text-muted">{dev.type} Device</span>
                      </div>
                    </div>

                    <DeviceStatusBadge
                      status={activeStatus}
                      latencyMs={realtimeStatuses[dev.id]?.latencyMs}
                      lastPing={realtimeStatuses[dev.id]?.lastPing}
                    />
                  </div>

                  <div className="text-xs text-text-muted space-y-1 bg-canvas/60 p-3 rounded-xl border border-border-subtle">
                    <div className="flex items-center justify-between">
                      <span>{isEn ? "Connection:" : "Alamat IP / Koneksi:"}</span>
                      <span className="font-mono font-bold text-text-primary">
                        {dev.ip ? `${dev.ip}${dev.port ? `:${dev.port}` : ""}` : "USB / Local"}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>{isEn ? "Location:" : "Lokasi Meja:"}</span>
                      <span className="font-medium text-text-primary">
                        {dev.location || (isEn ? "Main Cashier" : "Kasir Utama")}
                      </span>
                    </div>
                    <div className="flex items-center justify-between">
                      <span>{isEn ? "Condition:" : "Kondisi Alat:"}</span>
                      <span className="font-semibold text-text-primary">
                        {activeStatus === "ONLINE"
                          ? isEn
                            ? "Ready"
                            : "Siap Beroperasi"
                          : activeStatus === "TIMEOUT"
                            ? isEn
                              ? "Connection Timeout"
                              : "Waktu Tunggu Habis (Timeout)"
                            : isEn
                              ? "Disconnected / Check Cable"
                              : "Tidak Terhubung / Cek Kabel"}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Aksi Test & CRUD */}
                <div className="pt-3 border-t border-border-subtle flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <TijarahButton
                      type="button"
                      heroVariant="outline"
                      size="sm"
                      isLoading={testingDeviceId === dev.id}
                      onClick={() => handlePingSingle(dev)}
                      className="text-[11px] px-2.5 h-7 font-bold flex items-center gap-1"
                    >
                      <Wifi className="w-3 h-3 text-primary-sage" />
                      <span>{isEn ? "Ping" : "Ping Alat"}</span>
                    </TijarahButton>

                    {dev.type !== "Scanner" && (
                      <TijarahButton
                        type="button"
                        heroVariant="outline"
                        size="sm"
                        onClick={() => handleTestPrint(dev)}
                        className="text-[11px] px-2.5 h-7 font-bold flex items-center gap-1"
                      >
                        <Printer className="w-3 h-3 text-primary-sage" />
                        <span>{isEn ? "Test Print" : "Cetak Uji"}</span>
                      </TijarahButton>
                    )}

                    {dev.status === "ERROR" && (
                      <span className="text-[10px] text-status-danger font-bold flex items-center gap-1">
                        <AlertTriangle className="w-3 h-3" />
                        {isEn ? "Paper / Error" : "Perlu Kertas"}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1">
                    <TijarahButton
                      type="button"
                      heroVariant="ghost"
                      size="sm"
                      onClick={() => handleOpenEdit(dev)}
                      className="text-[11px] px-2 h-7 font-bold text-primary-sage"
                    >
                      <Edit2 className="w-3 h-3 mr-0.5" />
                      <span>{isEn ? "Edit" : "Edit"}</span>
                    </TijarahButton>

                    <TijarahButton
                      type="button"
                      heroVariant="ghost"
                      size="sm"
                      onClick={() => setSelectedDeviceForDelete(dev)}
                      className="text-[11px] px-2 h-7 font-bold text-status-danger hover:bg-status-danger/10"
                    >
                      <Trash2 className="w-3 h-3" />
                    </TijarahButton>
                  </div>
                </div>
              </TijarahCard>
            );
          })}
        </div>
      )}
        </>
      )}

      {/* Hidden Receipt Template for Print Queue Actions */}
      {activePrintOrder && (
        <div
          ref={hiddenQueueReceiptRef}
          aria-hidden="true"
          className="fixed -left-[9999px] top-0 pointer-events-none opacity-0"
        >
          <ReceiptTemplate order={activePrintOrder} />
        </div>
      )}

      {/* Modal Form Perangkat */}
      <DeviceFormModal
        isOpen={isFormOpen}
        onClose={() => setIsFormOpen(false)}
        device={selectedDeviceForEdit}
        onSubmit={handleSubmitForm}
        isLoading={isSaving}
      />

      {/* Modal Hapus Perangkat */}
      <DeleteConfirmModal
        isOpen={!!selectedDeviceForDelete}
        onClose={() => setSelectedDeviceForDelete(null)}
        onConfirm={handleConfirmDelete}
        title={isEn ? "Delete POS Device" : "Hapus Perangkat POS"}
        itemName={selectedDeviceForDelete?.name || (isEn ? "Device" : "Perangkat")}
        isLoading={isDeleting}
      />
    </div>
  );
};

export default DevicesPanel;
