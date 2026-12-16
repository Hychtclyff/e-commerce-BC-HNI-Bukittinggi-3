"use client";

import React, { useState } from "react";
import { Eraser, RefreshCw, Send } from "lucide-react";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { TijarahBadge } from "@/components/atom/tijarahBadge";
import apiClient from "@/lib/axios/client";
import { adminApi } from "../api/admin.api";
import { showToast } from "@/utils/toast";

interface AdminWaLogsTabProps {
  isEn: boolean;
  waLogs: any[];
  loadingWaLogs: boolean;
  onReload: () => Promise<void>;
  onCleared: () => void;
}

export const AdminWaLogsTab: React.FC<AdminWaLogsTabProps> = ({
  isEn,
  waLogs,
  loadingWaLogs,
  onReload,
  onCleared,
}) => {
  const [testPhone, setTestPhone] = useState("");
  const [testMessage, setTestMessage] = useState("");
  const [sendingTest, setSendingTest] = useState(false);
  const [clearingLogs, setClearingLogs] = useState(false);

  const handleTestSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testPhone.trim()) {
      showToast.error("Nomor Wajib Diisi", "Masukkan nomor WhatsApp tujuan uji coba.");
      return;
    }
    setSendingTest(true);
    try {
      const res = await adminApi.testWaNotification({
        phone: testPhone.trim(),
        message: testMessage.trim() || undefined,
      });
      if (res?.ok) {
        showToast.success("Test WA Diproses", `Status: ${res.provider} → ${res.targetPhone}`);
      } else {
        showToast.error("Test WA Gagal", res?.skippedReason || "Periksa konfigurasi WA di tab API & Config.");
      }
      await onReload();
    } catch (err: any) {
      showToast.error("Gagal", err?.response?.data?.message || err?.message);
    } finally {
      setSendingTest(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-text-primary">
            {isEn ? "WhatsApp Outbound Logs (MOCK / FONNTE / META)" : "Riwayat & Uji Pengiriman WhatsApp (MOCK / FONNTE / META)"}
          </h2>
          <p className="text-xs text-text-muted">
            Pastikan <code>WA_PROVIDER</code>, <code>WA_TRANSACTIONAL_TOKEN</code>, dan <code>OWNER_WA_PHONE</code> sudah diisi di tab API &amp; Config.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <TijarahButton
            type="button"
            tijarahVariant="secondary"
            size="sm"
            isLoading={loadingWaLogs}
            onClick={() => void onReload()}
            className="text-xs h-8 px-3"
          >
            <RefreshCw className="w-3.5 h-3.5 mr-1" />
            {isEn ? "Refresh" : "Muat Ulang"}
          </TijarahButton>
          <TijarahButton
            type="button"
            tijarahVariant="outline"
            size="sm"
            isLoading={clearingLogs}
            isDisabled={clearingLogs}
            onClick={async () => {
              if (clearingLogs) return;
              setClearingLogs(true);
              try {
                await apiClient.delete("/admin/wa-logs");
                onCleared();
                showToast.success("Log WA Dibersihkan", "Seluruh riwayat log WA telah dihapus.");
              } catch (err: any) {
                showToast.error("Gagal", err?.message || "Gagal membersihkan log WA.");
              } finally {
                setClearingLogs(false);
              }
            }}
            className="text-xs h-8 px-3"
          >
            <Eraser className="w-3.5 h-3.5 mr-1" />
            {isEn ? "Clear" : "Bersihkan"}
          </TijarahButton>
        </div>
      </div>

      {/* Form Test Kirim WA */}
      <form onSubmit={handleTestSend} className="p-3.5 rounded-xl border border-primary-sage/30 bg-primary-sage/5 flex flex-wrap items-end gap-2 text-xs">
        <div className="w-full sm:w-48">
          <label className="text-[11px] font-bold text-text-muted block mb-1">No. WA Uji Coba*</label>
          <input
            type="text"
            value={testPhone}
            onChange={(e) => setTestPhone(e.target.value)}
            placeholder="0812xxxxxxxx"
            className="w-full h-8 px-2.5 rounded-lg border border-border-subtle bg-surface text-xs"
          />
        </div>
        <div className="flex-1 min-w-[200px]">
          <label className="text-[11px] font-bold text-text-muted block mb-1">Pesan (Opsional)</label>
          <input
            type="text"
            value={testMessage}
            onChange={(e) => setTestMessage(e.target.value)}
            placeholder="Kosongkan untuk pesan uji otomatis..."
            className="w-full h-8 px-2.5 rounded-lg border border-border-subtle bg-surface text-xs"
          />
        </div>
        <TijarahButton
          type="submit"
          size="sm"
          tijarahVariant="primary"
          isLoading={sendingTest}
          className="h-8 px-3 text-xs font-bold flex items-center gap-1.5"
        >
          <Send className="w-3.5 h-3.5" />
          <span>Test Kirim WA</span>
        </TijarahButton>
      </form>

      {waLogs.length === 0 ? (
        <p className="text-xs text-text-muted py-6 text-center">
          {isEn ? "No WhatsApp logs recorded yet." : "Belum ada catatan pengiriman WhatsApp. Coba klik Test Kirim WA di atas."}
        </p>
      ) : (
        <div className="space-y-2 max-h-[520px] overflow-y-auto">
          {waLogs.map((log: any) => (
            <div key={log.id} className="p-3 rounded-xl border border-border-subtle bg-canvas text-xs space-y-1.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-1.5">
                  <TijarahBadge
                    tijarahVariant={log.status === "SENT" ? "success" : log.status === "FAILED" ? "danger" : "warning"}
                  >
                    {log.status} ({log.provider})
                  </TijarahBadge>
                  <TijarahBadge tijarahVariant="secondary">{log.channel}</TijarahBadge>
                  <span className="font-mono font-bold text-text-primary">{log.targetPhone}</span>
                  {log.redirectedToTest && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-primary-sage/10 text-primary-sage font-semibold">
                      DEV_REDIRECT
                    </span>
                  )}
                </div>
                <span className="text-[10px] font-mono text-text-muted">
                  {log.createdAt ? new Date(log.createdAt).toLocaleString(isEn ? "en-US" : "id-ID") : ""}
                </span>
              </div>
              <p className="text-text-primary whitespace-pre-wrap leading-relaxed">{log.message}</p>
              {log.errorReason && <p className="text-[11px] text-status-danger font-medium">{log.errorReason}</p>}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
