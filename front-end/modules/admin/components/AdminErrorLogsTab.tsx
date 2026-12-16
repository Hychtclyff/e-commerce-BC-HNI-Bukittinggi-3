"use client";

import React, { useMemo, useState } from "react";
import { Check, ChevronDown, ChevronUp, Database, Globe, RotateCcw, Server, Trash2, Wifi } from "lucide-react";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { TijarahBadge } from "@/components/atom/tijarahBadge";
import { adminApi, type ErrorCategory, type SystemErrorLogItem } from "../api/admin.api";
import { showToast } from "@/utils/toast";

interface AdminErrorLogsTabProps {
  isEn: boolean;
  errorLogs: SystemErrorLogItem[];
  onRefresh: () => Promise<void> | void;
}

const CATEGORY_META: Array<{ id: "ALL" | ErrorCategory; label: string; icon: React.ReactNode }> = [
  { id: "ALL", label: "Semua", icon: null },
  { id: "SERVER", label: "Server / API", icon: <Server className="w-3.5 h-3.5" /> },
  { id: "DATABASE", label: "Database", icon: <Database className="w-3.5 h-3.5" /> },
  { id: "FRONTEND", label: "Front-End", icon: <Globe className="w-3.5 h-3.5" /> },
  { id: "EXTERNAL", label: "Eksternal (WA/Xendit/HSIS)", icon: <Wifi className="w-3.5 h-3.5" /> },
  { id: "CRON", label: "Cron / Outbox", icon: null },
];

export const AdminErrorLogsTab: React.FC<AdminErrorLogsTabProps> = ({
  isEn,
  errorLogs,
  onRefresh,
}) => {
  const [statusFilter, setStatusFilter] = useState<"all" | "open" | "resolved">("open");
  const [categoryFilter, setCategoryFilter] = useState<"ALL" | ErrorCategory>("ALL");
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [resolvingId, setResolvingId] = useState<string | null>(null);

  const countsByCategory = useMemo(() => {
    const counts: Record<string, number> = {
      ALL: errorLogs.length,
      SERVER: 0,
      DATABASE: 0,
      FRONTEND: 0,
      EXTERNAL: 0,
      CRON: 0,
    };
    for (const item of errorLogs) {
      const cat = item.category || "SERVER";
      counts[cat] = (counts[cat] || 0) + 1;
    }
    return counts;
  }, [errorLogs]);

  const openErrorCount = useMemo(
    () => errorLogs.filter((e) => !e.resolved).length,
    [errorLogs]
  );

  const filteredLogs = useMemo(() => {
    return errorLogs.filter((item) => {
      if (statusFilter === "open" && item.resolved) return false;
      if (statusFilter === "resolved" && !item.resolved) return false;
      const cat = item.category || "SERVER";
      if (categoryFilter !== "ALL" && cat !== categoryFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${item.message} ${item.source} ${item.path || ""} ${item.userEmail || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [errorLogs, statusFilter, categoryFilter, search]);

  const allVisibleSelected =
    filteredLogs.length > 0 && filteredLogs.every((l) => selectedIds.includes(l.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredLogs.map((l) => l.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleBulkDelete = async () => {
    if (selectedIds.length === 0) return;
    setIsDeleting(true);
    try {
      const res = await adminApi.bulkDeleteErrorLogs(selectedIds);
      showToast.success("Bulk Delete Berhasil", `${res.deletedCount} log error berhasil dihapus.`);
      setSelectedIds([]);
      await onRefresh();
    } catch (err: any) {
      showToast.error("Gagal Hapus Massal", err?.response?.data?.message || err?.message);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleResolve = async (id: string, resolved: boolean) => {
    if (resolvingId) return;
    setResolvingId(id);
    try {
      await adminApi.resolveErrorLog(id, resolved);
      await onRefresh();
    } catch (err: any) {
      showToast.error("Gagal", err?.message || "Gagal memperbarui status error.");
    } finally {
      setResolvingId(null);
    }
  };

  const handleClearResolved = async () => {
    if (isClearing) return;
    setIsClearing(true);
    try {
      const res = await adminApi.clearErrorLogs(false);
      showToast.success("Log Dibersihkan", `${res?.deletedCount ?? 0} log error selesai dihapus.`);
      setSelectedIds([]);
      await onRefresh();
    } catch (err: any) {
      showToast.error("Gagal", err?.message);
    } finally {
      setIsClearing(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-text-primary">
            {isEn ? "System & Runtime Error Logs" : "Log Error Sistem (Server, Database & Front-End)"}
          </h2>
          <p className="text-xs text-text-muted">
            {isEn
              ? "Categorized error tracking with bulk selection & deletion."
              : "Klasifikasi otomatis error Server, Database, Front-End, Eksternal, dan Cron dengan bulk delete."}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {selectedIds.length > 0 && (
            <TijarahButton
              type="button"
              size="sm"
              tijarahVariant="danger"
              isLoading={isDeleting}
              onClick={handleBulkDelete}
              className="text-xs font-bold px-3 flex items-center gap-1.5"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Hapus Terpilih ({selectedIds.length})</span>
            </TijarahButton>
          )}
          <TijarahButton
            type="button"
            size="sm"
            tijarahVariant="outline"
            isLoading={isClearing}
            isDisabled={isClearing}
            onClick={handleClearResolved}
            className="text-xs font-bold px-3 flex items-center gap-1.5"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Hapus yang Selesai</span>
          </TijarahButton>
        </div>
      </div>

      {/* Category Summary Panel */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        {CATEGORY_META.map((cat) => {
          const isActive = categoryFilter === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer ${
                isActive
                  ? "border-primary-sage bg-primary-sage/10 text-primary-sage"
                  : "border-border-subtle bg-canvas text-text-muted hover:text-text-primary"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="flex items-center gap-1 truncate">
                  {cat.icon}
                  {cat.label}
                </span>
                <span className="font-mono text-xs">{countsByCategory[cat.id] || 0}</span>
              </div>
            </button>
          );
        })}
      </div>

      {/* Status + Search + Select All */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-text-primary px-2.5 py-1.5 rounded-lg border border-border-subtle bg-canvas cursor-pointer">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={toggleSelectAll}
              className="rounded border-border-subtle"
            />
            <span>Pilih Semua ({filteredLogs.length})</span>
          </label>
          {(
            [
              { id: "open", label: `Belum Selesai (${openErrorCount})` },
              { id: "resolved", label: "Selesai" },
              { id: "all", label: `Semua (${errorLogs.length})` },
            ] as const
          ).map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                statusFilter === f.id
                  ? "bg-primary-sage text-white"
                  : "bg-canvas text-text-muted border border-border-subtle hover:text-text-primary"
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Cari pesan error, endpoint, atau source..."
          className="w-full sm:w-72 h-8 px-3 rounded-lg border border-border-subtle bg-canvas text-xs"
        />
      </div>

      {filteredLogs.length === 0 ? (
        <p className="text-xs text-text-muted py-6 text-center">
          Tidak ada log error pada filter ini. Sistem berjalan normal.
        </p>
      ) : (
        <div className="space-y-2.5 max-h-[560px] overflow-y-auto">
          {filteredLogs.map((errItem) => {
            const isExpanded = expandedId === errItem.id;
            const isChecked = selectedIds.includes(errItem.id);
            const cat = errItem.category || "SERVER";
            return (
              <div
                key={errItem.id}
                className={`p-3.5 rounded-xl border text-xs space-y-2 ${
                  errItem.resolved
                    ? "border-border-subtle bg-canvas/60 opacity-75"
                    : "border-rose-500/30 bg-rose-500/5"
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-start gap-2.5 min-w-0 flex-1">
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleSelectOne(errItem.id)}
                      className="mt-1 rounded border-border-subtle cursor-pointer"
                    />
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <TijarahBadge
                          tijarahVariant={errItem.level === "FATAL" ? "danger" : "warning"}
                          className="text-[10px]"
                        >
                          {errItem.level} {errItem.statusCode ? `• ${errItem.statusCode}` : ""}
                        </TijarahBadge>
                        <TijarahBadge tijarahVariant="secondary" className="text-[10px]">
                          {cat}
                        </TijarahBadge>
                        <span className="font-mono text-[10px] font-bold text-text-muted">
                          {errItem.source}
                        </span>
                        {errItem.method && errItem.path && (
                          <span className="font-mono text-[10px] text-primary-sage">
                            {errItem.method} {errItem.path}
                          </span>
                        )}
                      </div>
                      <p className="font-semibold text-text-primary break-words">{errItem.message}</p>
                      <p className="text-[10px] font-mono text-text-muted">
                        {errItem.userEmail ? `${errItem.userEmail} • ` : ""}
                        {new Date(errItem.createdAt).toLocaleString(isEn ? "en-US" : "id-ID")}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {errItem.stack && (
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : errItem.id)}
                        className="px-2 py-1 rounded-lg border border-border-subtle bg-surface text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                      >
                        {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                        <span>Stack</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleResolve(errItem.id, !errItem.resolved)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                        errItem.resolved
                          ? "bg-surface border border-border-subtle text-text-muted hover:text-text-primary"
                          : "bg-emerald-600 text-white hover:bg-emerald-700"
                      }`}
                    >
                      {errItem.resolved ? <RotateCcw className="w-3 h-3" /> : <Check className="w-3 h-3" />}
                      <span>{errItem.resolved ? "Buka Lagi" : "Selesai"}</span>
                    </button>
                  </div>
                </div>

                {isExpanded && errItem.stack && (
                  <pre className="p-2.5 rounded-lg bg-slate-950 text-slate-200 text-[10px] font-mono whitespace-pre-wrap break-words max-h-48 overflow-y-auto">
                    {errItem.stack}
                  </pre>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
