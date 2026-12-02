"use client";

import React, { useState, useEffect, useCallback } from "react";
import type { StoreInventoryItem } from "../../../types/store.types";
import {
  storeStockMovementApi,
  type StockMovementType,
  type IStockMovementRow,
} from "../../../api/storeStockMovement.api";
import { TijarahCard } from "@/components/atom/tijarahCard";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { TijarahInput } from "@/components/atom/tijarahInput";
import { TijarahBadge } from "@/components/atom/tijarahBadge";
import { showToast } from "@/utils/toast";
import { formatDate } from "@/utils/formatters";
import { PackageMinus, RefreshCw, CheckCircle2, Layers } from "lucide-react";

type MovementType = StockMovementType;

export interface IQuickStockOutPanelProps {
  inventory: StoreInventoryItem[];
  onMovementRecorded?: () => void;
}

const MOVEMENT_LABELS: Record<MovementType, string> = {
  PERSONAL_USE: "Pemakaian Pribadi (Owner/Staf)",
  UNPOSTED_DEBT: "Hutang Belum Input HSIS",
  NON_AGENT_SALE: "Penjualan Non-Agen / Eceran",
  FRACTION_BREAKDOWN: "Pecah Kemasan (mis. Box -> Sachet)",
};

export const QuickStockOutPanel: React.FC<IQuickStockOutPanelProps> = ({
  inventory,
  onMovementRecorded,
}) => {
  const [productId, setProductId] = useState<string>("");
  const [movementType, setMovementType] = useState<MovementType>("PERSONAL_USE");
  const [qty, setQty] = useState<string>("1");
  const [targetProductId, setTargetProductId] = useState<string>("");
  const [breakdownQty, setBreakdownQty] = useState<string>("20");
  const [recipientOrDebtorName, setRecipientOrDebtorName] = useState<string>("");
  const [notes, setNotes] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);

  const [movements, setMovements] = useState<IStockMovementRow[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const loadMovements = useCallback(async () => {
    setLoadingList(true);
    try {
      const rows = await storeStockMovementApi.listMovements(30);
      setMovements(rows);
    } catch {
      // ignore initial load error
    } finally {
      setLoadingList(false);
    }
  }, []);

  useEffect(() => {
    void loadMovements();
  }, [loadMovements]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const numQty = Math.floor(Number(qty || 0));
    if (!productId || numQty <= 0) {
      showToast.error("Validasi", "Pilih produk dan masukkan jumlah > 0.");
      return;
    }

    setSubmitting(true);
    try {
      await storeStockMovementApi.recordMovement({
        productId,
        movementType,
        qty: numQty,
        targetProductId:
          movementType === "FRACTION_BREAKDOWN" && targetProductId
            ? targetProductId
            : undefined,
        breakdownQty:
          movementType === "FRACTION_BREAKDOWN"
            ? Math.floor(Number(breakdownQty || 0))
            : undefined,
        recipientOrDebtorName: recipientOrDebtorName.trim() || undefined,
        notes: notes.trim() || undefined,
      });

      showToast.success(
        "Mutasi Stok Tercatat",
        `Stok fisik dikurangi (-${numQty}) untuk ${MOVEMENT_LABELS[movementType]}.`,
      );
      setQty("1");
      setRecipientOrDebtorName("");
      setNotes("");
      await loadMovements();
      onMovementRecorded?.();
    } catch (err: any) {
      showToast.error(
        "Gagal Mencatat Mutasi",
        err?.response?.data?.message || err?.message || "Terjadi kesalahan.",
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleMarkPosted = async (id: string) => {
    try {
      await storeStockMovementApi.markHsisPosted(id);
      showToast.success("Status Diperbarui", "Mutasi ditandai sudah masuk HSIS.");
      await loadMovements();
    } catch (err: any) {
      showToast.error("Gagal", err?.message || "Tidak dapat memperbarui status.");
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
      <TijarahCard className="lg:col-span-5 p-4 space-y-4">
        <div className="flex items-center gap-2 border-b border-border-subtle pb-3">
          <PackageMinus className="w-4 h-4 text-primary-sage" />
          <div>
            <h3 className="text-sm font-bold text-text-primary">
              Quick Stock-Out (Non-HSIS & Eceran)
            </h3>
            <p className="text-xs text-text-muted">
              Catat barang keluar fisik di luar invoice HSIS agar stok rak tetap sinkron.
            </p>
          </div>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="block text-xs font-semibold text-text-primary mb-1">
              Jenis Mutasi
            </label>
            <select
              value={movementType}
              onChange={(e) => setMovementType(e.target.value as MovementType)}
              className="w-full rounded-lg border border-border-subtle bg-surface px-3 py-2 text-xs text-text-primary"
            >
              {Object.entries(MOVEMENT_LABELS).map(([k, label]) => (
                <option key={k} value={k}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-text-primary mb-1">
              Produk Sumber
            </label>
            <select
              value={productId}
              onChange={(e) => setProductId(e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-surface px-3 py-2 text-xs text-text-primary"
            >
              <option value="">-- Pilih Produk --</option>
              {inventory.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name} (Stok: {item.stock})
                </option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-text-primary mb-1">
                Jumlah Keluar
              </label>
              <TijarahInput
                type="number"
                min={1}
                value={qty}
                onChange={(e) => setQty(e.target.value)}
              />
            </div>

            {movementType === "FRACTION_BREAKDOWN" ? (
              <div>
                <label className="block text-xs font-semibold text-text-primary mb-1">
                  Isi Pecahan / Kemasan
                </label>
                <TijarahInput
                  type="number"
                  min={1}
                  value={breakdownQty}
                  onChange={(e) => setBreakdownQty(e.target.value)}
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-text-primary mb-1">
                  Penerima / Penghutang
                </label>
                <TijarahInput
                  placeholder="Nama (opsional)"
                  value={recipientOrDebtorName}
                  onChange={(e) => setRecipientOrDebtorName(e.target.value)}
                />
              </div>
            )}
          </div>

          {movementType === "FRACTION_BREAKDOWN" && (
            <div>
              <label className="block text-xs font-semibold text-text-primary mb-1">
                Produk Pecahan Tujuan (Eceran)
              </label>
              <select
                value={targetProductId}
                onChange={(e) => setTargetProductId(e.target.value)}
                className="w-full rounded-lg border border-border-subtle bg-surface px-3 py-2 text-xs text-text-primary"
              >
                <option value="">Otomatis dari relasi parent_product_id</option>
                {inventory.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name} (Stok: {item.stock})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-semibold text-text-primary mb-1">
              Catatan
            </label>
            <TijarahInput
              placeholder="Contoh: Ambil 1 box Sevel untuk eceran sachet"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <TijarahButton
            type="submit"
            tijarahVariant="primary"
            className="w-full text-xs font-bold"
            isDisabled={submitting}
          >
            {submitting ? "Menyimpan..." : "Catat Mutasi Stok Fisik"}
          </TijarahButton>
        </form>
      </TijarahCard>

      <TijarahCard className="lg:col-span-7 p-4 space-y-3">
        <div className="flex items-center justify-between border-b border-border-subtle pb-3">
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary-sage" />
            <h3 className="text-sm font-bold text-text-primary">
              Riwayat Mutasi Stok Fisik ({movements.length})
            </h3>
          </div>
          <TijarahButton
            type="button"
            tijarahVariant="secondary"
            size="sm"
            onClick={() => void loadMovements()}
            isDisabled={loadingList}
          >
            <RefreshCw className="w-3.5 h-3.5" />
          </TijarahButton>
        </div>

        <div className="space-y-2 max-h-[420px] overflow-y-auto">
          {movements.length === 0 ? (
            <p className="text-xs text-text-muted py-6 text-center">
              Belum ada catatan mutasi stok fisik.
            </p>
          ) : (
            movements.map((m) => (
              <div
                key={m.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border-subtle p-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-semibold text-text-primary">
                    {m.productName} (-{m.qty}
                    {m.addedChildQty ? `, pecahan +${m.addedChildQty}` : ""})
                  </div>
                  <div className="text-[11px] text-text-muted">
                    {MOVEMENT_LABELS[m.movementType]}
                    {m.recipientOrDebtor ? ` • ${m.recipientOrDebtor}` : ""}
                    {m.notes ? ` • ${m.notes}` : ""}
                  </div>
                  <div className="text-[10px] text-text-muted">
                    {formatDate(m.createdAt)}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <TijarahBadge
                    tijarahVariant={
                      m.hsisSyncStatus === "PENDING_HSIS"
                        ? "warning"
                        : m.hsisSyncStatus === "POSTED"
                          ? "success"
                          : "secondary"
                    }
                  >
                    {m.hsisSyncStatus}
                  </TijarahBadge>

                  {m.hsisSyncStatus === "PENDING_HSIS" && (
                    <TijarahButton
                      type="button"
                      size="sm"
                      tijarahVariant="secondary"
                      onClick={() => void handleMarkPosted(m.id)}
                      className="text-[11px]"
                    >
                      <CheckCircle2 className="w-3 h-3 mr-1" />
                      Tandai Masuk HSIS
                    </TijarahButton>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      </TijarahCard>
    </div>
  );
};
