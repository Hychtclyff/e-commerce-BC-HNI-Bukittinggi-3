"use client";

import React, { useState, useEffect, useCallback } from "react";
import Link from "next/link";
import { useLocale } from "next-intl";
import {
  ShieldCheck,
  Image as ImageIcon,
  KeyRound,
  Users,
  Activity,
  Save,
  Plus,
  Trash2,
  RefreshCw,
  ArrowLeft,
  CheckCircle2,
  AlertTriangle,
  Database,
  Server,
  Play,
  Terminal,
  Bug,
  Check,
  RotateCcw,
  Eraser,
  ChevronDown,
  ChevronUp,
  MessageCircle,
  CreditCard,
} from "lucide-react";
import { AdminSubscriptionsTab } from "./AdminSubscriptionsTab";
import { AdminErrorLogsTab } from "./AdminErrorLogsTab";
import { AdminHealthTab } from "./AdminHealthTab";
import { AdminAuditTab } from "./AdminAuditTab";
import { AdminWaLogsTab } from "./AdminWaLogsTab";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { TijarahBadge } from "@/components/atom/tijarahBadge";
import { TijarahAsyncSelect } from "@/components/atom/TijarahAsyncSelect";
import { MediaUploader } from "@/modules/media/components/MediaUploader";
import { showToast } from "@/utils/toast";
import apiClient from "@/lib/axios/client";
import {
  adminApi,
  SystemConfigItem,
  SystemAssetItem,
  ServerHealthStatus,
  MigrationStatusData,
  MigrationRunResult,
  SystemErrorLogItem,
  AuditLogItem,
} from "../api/admin.api";

type AdminTab = "assets" | "configs" | "subscriptions" | "migrations" | "errors" | "wa_logs" | "health" | "audit";

const USER_TYPE_OPTIONS = [
  { id: "OWNER", label: "OWNER (Pemilik)", keywords: "owner pemilik" },
  { id: "ADMIN", label: "ADMIN (Administrator)", keywords: "admin sistem" },
  { id: "STOKIS", label: "STOKIS / MANAGER", keywords: "stokis manager erp" },
  { id: "STAFF", label: "STAFF / KASIR", keywords: "staff kasir gudang" },
  { id: "AGENT", label: "AGENT / AGEN HNI", keywords: "agen hni member" },
  { id: "CUSTOMER", label: "CUSTOMER (Konsumen)", keywords: "customer konsumen" },
];

const POSITION_OPTIONS = [
  { id: "Owner BC3", label: "Owner BC3" },
  { id: "Store Manager", label: "Store Manager" },
  { id: "Admin IT & Integrasi", label: "Admin IT & Integrasi" },
  { id: "Kasir / Frontliner", label: "Kasir / Frontliner" },
  { id: "Gudang & Packing", label: "Gudang & Packing" },
  { id: "Keuangan & Rekonsiliasi", label: "Keuangan & Rekonsiliasi" },
  { id: "Agen Mitra", label: "Agen Mitra" },
  { id: "Pelanggan", label: "Pelanggan" },
];

export function AdminPanelView() {
  const locale = useLocale();
  const isEn = locale === "en";
  const [activeTab, setActiveTab] = useState<AdminTab>("assets");
  const [loading, setLoading] = useState(true);
  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);
  const [auditLogs, setAuditLogs] = useState<AuditLogItem[]>([]);

  const [assets, setAssets] = useState<SystemAssetItem[]>([]);
  const [configs, setConfigs] = useState<SystemConfigItem[]>([]);
  const [configDraft, setConfigDraft] = useState<Record<string, string>>({});
  const [configCategoryFilter, setConfigCategoryFilter] = useState<string>("ALL");
  const [configSearch, setConfigSearch] = useState("");
  const [health, setHealth] = useState<ServerHealthStatus | null>(null);
  const [migrationStatus, setMigrationStatus] = useState<MigrationStatusData | null>(null);
  const [runningMigration, setRunningMigration] = useState<string | null>(null);
  const [migrationOutput, setMigrationOutput] = useState<MigrationRunResult | null>(null);
  const [clearingCache, setClearingCache] = useState(false);
  const [errorLogs, setErrorLogs] = useState<SystemErrorLogItem[]>([]);
  const [waLogs, setWaLogs] = useState<any[]>([]);
  const [loadingWaLogs, setLoadingWaLogs] = useState(false);

  const loadWaLogs = useCallback(async () => {
    setLoadingWaLogs(true);
    try {
      const res: any = await apiClient.get("/admin/wa-logs?limit=50");
      setWaLogs(res?.data?.data || []);
    } catch {
      // ignore
    } finally {
      setLoadingWaLogs(false);
    }
  }, []);

  useEffect(() => {
    if (activeTab === "wa_logs") {
      void loadWaLogs();
    }
  }, [activeTab, loadWaLogs]);
  const [expandedErrorId, setExpandedErrorId] = useState<string | null>(null);

  // New / Edit asset form
  const [assetKey, setAssetKey] = useState("TIJARAH_LOGO");
  const [assetCategory, setAssetCategory] = useState<"BRAND" | "COURIER" | "BANK" | "LANDING">("BRAND");
  const [assetLabel, setAssetLabel] = useState("Logo Utama Tijarah");
  const [assetImageUrl, setAssetImageUrl] = useState("");
  const [savingAsset, setSavingAsset] = useState(false);
  const [savingConfigs, setSavingConfigs] = useState(false);
  const [savingUserId, setSavingUserId] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [a, c, h, logsRes, migRes, errRes] = await Promise.all([
        adminApi.getAssets().catch(() => []),
        adminApi.getConfigs().catch(() => []),
        adminApi.getHealth().catch(() => null),
        adminApi.getAuditLogs({ limit: 100 }).catch(() => []),
        adminApi.getMigrationStatus().catch(() => null),
        adminApi.getErrorLogs({ status: "all", limit: 150 }).catch(() => []),
      ]);
      setAssets(a);
      setConfigs(c);
      const draft: Record<string, string> = {};
      c.forEach((item) => {
        draft[item.key] = item.value || "";
      });
      setConfigDraft(draft);
      setHealth(h);
      setAuditLogs(Array.isArray(logsRes) ? logsRes : []);
      setMigrationStatus(migRes);
      setErrorLogs(Array.isArray(errRes) ? errRes : []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  const handleSaveAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetKey.trim() || !assetImageUrl.trim()) {
      showToast.error("Data Belum Lengkap", "Asset Key dan URL Gambar wajib diisi.");
      return;
    }
    setSavingAsset(true);
    try {
      await adminApi.upsertAsset({
        assetKey: assetKey.trim().toUpperCase(),
        category: assetCategory,
        label: assetLabel.trim() || assetKey.trim(),
        imageUrl: assetImageUrl.trim(),
        altText: assetLabel.trim() || assetKey.trim(),
        isActive: true,
      });
      showToast.success("Asset Tersimpan", `Asset ${assetKey.toUpperCase()} berhasil diperbarui.`);
      await loadAll();
    } catch (err: any) {
      showToast.error("Gagal", err?.message || "Tidak dapat menyimpan asset.");
    } finally {
      setSavingAsset(false);
    }
  };

  const handleSaveConfigs = async () => {
    setSavingConfigs(true);
    try {
      const items = configs.map((c) => ({
        key: c.key,
        value: configDraft[c.key] ?? "",
        category: c.category,
        label: c.label,
        isSecret: c.isSecret,
      }));
      const updated = await adminApi.updateConfigs(items);
      setConfigs(updated);
      showToast.success("Konfigurasi Tersimpan", "Pengaturan integrasi terpusat berhasil diperbarui.");
    } catch (err: any) {
      showToast.error("Gagal", err?.message || "Gagal menyimpan konfigurasi.");
    } finally {
      setSavingConfigs(false);
    }
  };

  const handleRunMigration = async (mode: "schema_guard" | "rbac_seed" | "db_sync") => {
    setRunningMigration(mode);
    try {
      const res = await adminApi.runMigration(mode);
      setMigrationOutput(res);
      const nextStatus = await adminApi.getMigrationStatus().catch(() => null);
      if (nextStatus) setMigrationStatus(nextStatus);
      if (res.success) {
        showToast.success("Migrasi Selesai", `${mode} berhasil (${res.durationMs} ms).`);
      } else {
        showToast.error("Migrasi Gagal", `${mode} selesai dengan exit code ${res.exitCode ?? 1}.`);
      }
    } catch (err: any) {
      showToast.error("Error Migrasi", err?.message || "Gagal menjalankan migrasi.");
    } finally {
      setRunningMigration(null);
    }
  };

  const handleClearCache = async () => {
    setClearingCache(true);
    try {
      const res = await adminApi.clearCache();
      showToast.success(
        "Cache Dibersihkan",
        `${res.clearedConfigKeys} cache konfigurasi & asset publik telah di-reset.`
      );
    } catch (err: any) {
      showToast.error("Gagal Clear Cache", err?.message || "Gagal membersihkan cache.");
    } finally {
      setClearingCache(false);
    }
  };

  const openErrorCount = errorLogs.filter((e) => !e.resolved).length;
  const configCategories = ["ALL", ...Array.from(new Set(configs.map((c) => c.category)))];
  const filteredConfigs = configs.filter((c) => {
    if (configCategoryFilter !== "ALL" && c.category !== configCategoryFilter) return false;
    const q = configSearch.trim().toLowerCase();
    if (!q) return true;
    return `${c.key} ${c.label} ${c.category} ${c.description || ""}`.toLowerCase().includes(q);
  });

  return (
    <div className="h-dvh flex flex-col overflow-hidden bg-canvas text-text-primary">
      <header className="shrink-0 bg-surface border-b border-border-subtle z-30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-xl bg-primary-sage/15 text-primary-sage flex items-center justify-center">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <h1 className="text-sm sm:text-base font-bold text-text-primary">
              {isEn ? "Tijarah Central Admin Panel" : "Panel Admin Terpusat Tijarah"}
            </h1>
            <p className="text-[11px] text-text-muted">
              {isEn
                ? "Centralized Asset Management, API Integrations, Users/Roles/Positions & Server Health"
                : "Manajemen Asset, Konfigurasi API Terpusat, User/Role/Position & Health Server"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <TijarahButton
            type="button"
            tijarahVariant="secondary"
            size="sm"
            isLoading={loading}
            onClick={loadAll}
            className="text-xs h-8 px-3 flex items-center gap-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{isEn ? "Refresh" : "Muat Ulang"}</span>
          </TijarahButton>
          <Link href={`/${locale}/store?tab=orders`}>
            <TijarahButton
              type="button"
              tijarahVariant="outline"
              size="sm"
              className="text-xs h-8 px-3 flex items-center gap-1.5"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{isEn ? "Back to ERP" : "Kembali ke ERP"}</span>
            </TijarahButton>
          </Link>
        </div>
      </header>

      <main className="flex-1 overflow-y-auto w-full max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: "assets" as const, label: isEn ? "Assets & Logos" : "Asset & Logo", icon: <ImageIcon className="w-4 h-4" /> },
            { id: "configs" as const, label: isEn ? "Centralized API & Config" : "API & Config Terpusat", icon: <KeyRound className="w-4 h-4" /> },
            { id: "subscriptions" as const, label: isEn ? "Paid Services & Subs" : "Langganan & Layanan", icon: <CreditCard className="w-4 h-4" /> },
            { id: "migrations" as const, label: isEn ? "Migrations & DB" : "Migrasi & Sistem", icon: <Database className="w-4 h-4" /> },
            {
              id: "errors" as const,
              label: isEn
                ? `Error Logs${openErrorCount > 0 ? ` (${openErrorCount})` : ""}`
                : `Log Error${openErrorCount > 0 ? ` (${openErrorCount})` : ""}`,
              icon: <Bug className="w-4 h-4" />,
            },
            {
              id: "wa_logs" as const,
              label: isEn ? "WA Logs" : "Log WA",
              icon: <MessageCircle className="w-4 h-4" />,
            },
            { id: "health" as const, label: isEn ? "Server Health" : "Health Server", icon: <Activity className="w-4 h-4" /> },
            { id: "audit" as const, label: isEn ? "Audit Trail" : "Audit Aktivitas", icon: <ShieldCheck className="w-4 h-4" /> },
          ].map((tab) => (
            <TijarahButton
              key={tab.id}
              type="button"
              tijarahVariant={activeTab === tab.id ? "primary" : "secondary"}
              size="sm"
              onClick={() => setActiveTab(tab.id)}
              className="text-xs font-bold px-4 py-2 flex items-center gap-2 rounded-xl"
            >
              {tab.icon}
              <span>{tab.label}</span>
            </TijarahButton>
          ))}
        </div>

        {/* TAB 1: ASSET & LOGO */}
        {activeTab === "assets" && (
          <div className="space-y-6">
            <form
              onSubmit={handleSaveAsset}
              className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4"
            >
              <h2 className="text-sm font-bold text-text-primary">
                Upload / Perbarui Asset (Logo Tijarah, Kurir, Bank, Landing)
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="text-xs font-semibold text-text-primary block mb-1">
                    Kategori Asset
                  </label>
                  <TijarahAsyncSelect
                    value={assetCategory}
                    onChange={(val) => setAssetCategory(val as any)}
                    options={[
                      { id: "BRAND", label: "BRAND (Logo Tijarah / Toko)" },
                      { id: "COURIER", label: "COURIER (Logo JNE, J&T, Travel, dll)" },
                      { id: "BANK", label: "BANK (Logo BCA, BSI, BRI, QRIS)" },
                      { id: "LANDING", label: "LANDING (Hero & Banner)" },
                    ]}
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-text-primary block mb-1">
                    Asset Key (Contoh: TIJARAH_LOGO, COURIER_JNE, BANK_BCA)
                  </label>
                  <input
                    value={assetKey}
                    onChange={(e) => setAssetKey(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-border-subtle bg-canvas text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="text-xs font-semibold text-text-primary block mb-1">
                    Label Tampilan
                  </label>
                  <input
                    value={assetLabel}
                    onChange={(e) => setAssetLabel(e.target.value)}
                    className="w-full h-9 px-3 rounded-lg border border-border-subtle bg-canvas text-xs"
                  />
                </div>
              </div>

              <MediaUploader
                value={assetImageUrl}
                onChange={setAssetImageUrl}
                category="GENERAL"
                entityId={`admin_${assetKey.toLowerCase()}`}
                accept="image"
                label="Upload Logo / Gambar Asset"
                helperText="Mendukung PNG/SVG/JPG transparan atau tempel URL."
                allowManualUrl
                compact
              />

              <div className="flex justify-end">
                <TijarahButton
                  type="submit"
                  tijarahVariant="primary"
                  size="sm"
                  isLoading={savingAsset}
                  className="text-xs font-bold px-4 flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Simpan Asset</span>
                </TijarahButton>
              </div>
            </form>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {assets.map((item) => (
                <div
                  key={item.id}
                  onClick={() => {
                    setAssetKey(item.assetKey);
                    setAssetCategory(item.category);
                    setAssetLabel(item.label);
                    setAssetImageUrl(item.imageUrl || "");
                  }}
                  className="p-3.5 rounded-2xl border border-border-subtle bg-surface hover:border-primary-sage/50 cursor-pointer flex items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    {item.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={item.imageUrl}
                        alt={item.altText || item.label}
                        className="w-11 h-11 rounded-xl object-contain bg-canvas border border-border-subtle p-1 shrink-0"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-xl bg-canvas border border-border-subtle flex items-center justify-center text-text-muted shrink-0">
                        <ImageIcon className="w-4 h-4" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs font-bold text-text-primary truncate">
                          {item.label}
                        </span>
                        <TijarahBadge tijarahVariant="secondary" className="text-[9px]">
                          {item.category}
                        </TijarahBadge>
                      </div>
                      <p className="text-[10px] font-mono text-text-muted truncate">
                        {item.assetKey}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={deletingAssetId === item.id}
                    onClick={async (e) => {
                      e.stopPropagation();
                      if (deletingAssetId) return;
                      setDeletingAssetId(item.id);
                      try {
                        await adminApi.deleteAsset(item.id);
                        await loadAll();
                      } catch (err: any) {
                        showToast.error("Gagal", err?.message || "Gagal menghapus asset.");
                      } finally {
                        setDeletingAssetId(null);
                      }
                    }}
                    className="p-1.5 rounded-lg text-status-danger hover:bg-status-danger/10 disabled:opacity-40"
                    title="Hapus Asset"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 2: API & CONFIG TERPUSAT */}
        {activeTab === "configs" && (
          <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-text-primary">
                  Konfigurasi API &amp; Integrasi Terpusat
                </h2>
                <p className="text-xs text-text-muted">
                  Nilai di sini diprioritaskan oleh sistem sebelum fallback ke environment server (.env).
                </p>
              </div>
              <TijarahButton
                type="button"
                tijarahVariant="primary"
                size="sm"
                isLoading={savingConfigs}
                onClick={handleSaveConfigs}
                className="text-xs font-bold px-4 flex items-center gap-1.5"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Simpan Semua Config</span>
              </TijarahButton>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {configCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => setConfigCategoryFilter(cat)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                      configCategoryFilter === cat
                        ? "bg-primary-sage text-white"
                        : "bg-canvas text-text-muted border border-border-subtle hover:text-text-primary"
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
              <input
                type="text"
                value={configSearch}
                onChange={(e) => setConfigSearch(e.target.value)}
                placeholder="Cari key atau nama config..."
                className="w-full sm:w-64 h-8 px-3 rounded-lg border border-border-subtle bg-canvas text-xs"
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredConfigs.map((cfg) => {
                const isBooleanConfig = [
                  "GOOGLE_OAUTH_ENABLED",
                  "AUDIT_LOG_ENABLED",
                  "REQUIRE_EMAIL_VERIFICATION",
                  "ENABLE_DEV_QA",
                ].includes(cfg.key);
                const currentBool = String(configDraft[cfg.key] ?? "").toLowerCase() === "true";

                return (
                  <div
                    key={cfg.key}
                    className="p-3.5 rounded-xl border border-border-subtle bg-canvas space-y-1.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-bold text-text-primary">{cfg.label}</span>
                      <TijarahBadge
                        tijarahVariant={cfg.hasValue ? "success" : "warning"}
                        className="text-[10px]"
                      >
                        {cfg.category} • {cfg.hasValue ? "Terkonfigurasi" : "Kosong"}
                      </TijarahBadge>
                    </div>
                    <p className="text-[10px] font-mono text-text-muted">{cfg.key}</p>
                    {isBooleanConfig ? (
                      <div className="flex items-center gap-2 pt-0.5">
                        <button
                          type="button"
                          onClick={() =>
                            setConfigDraft((prev) => ({ ...prev, [cfg.key]: "true" }))
                          }
                          className={`flex-1 h-9 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                            currentBool
                              ? "bg-primary-sage text-white border-primary-sage shadow-sm"
                              : "bg-surface text-text-muted border-border-subtle hover:text-text-primary"
                          }`}
                        >
                          true (Aktif)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setConfigDraft((prev) => ({ ...prev, [cfg.key]: "false" }))
                          }
                          className={`flex-1 h-9 rounded-lg border text-xs font-bold transition-colors cursor-pointer ${
                            !currentBool
                              ? "bg-rose-600 text-white border-rose-600 shadow-sm"
                              : "bg-surface text-text-muted border-border-subtle hover:text-text-primary"
                          }`}
                        >
                          false (Nonaktif)
                        </button>
                      </div>
                    ) : (
                      <input
                        type={cfg.isSecret ? "password" : "text"}
                        value={configDraft[cfg.key] ?? ""}
                        onChange={(e) =>
                          setConfigDraft((prev) => ({ ...prev, [cfg.key]: e.target.value }))
                        }
                        placeholder={cfg.isSecret ? "Masukkan nilai baru untuk mengganti..." : "Nilai konfigurasi"}
                        className="w-full h-9 px-3 rounded-lg border border-border-subtle bg-surface text-xs font-mono"
                      />
                    )}
                    {cfg.description && (
                      <p className="text-[10px] text-text-muted">{cfg.description}</p>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* TAB 2b: LANGGANAN & LAYANAN BERBAYAR */}
        {activeTab === "subscriptions" && <AdminSubscriptionsTab isEn={isEn} />}

        {/* TAB 4: MIGRASI & KONTROL SISTEM */}
        {activeTab === "migrations" && (
          <div className="space-y-5">
            <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-sm font-bold text-text-primary">
                    Trigger Migrasi Manual &amp; Kontrol Di Balik Layar
                  </h2>
                  <p className="text-xs text-text-muted">
                    Jalankan sinkronisasi skema database, RBAC seeder, atau bersihkan cache runtime server secara langsung.
                  </p>
                </div>
                <TijarahButton
                  type="button"
                  size="sm"
                  tijarahVariant="outline"
                  isLoading={clearingCache}
                  onClick={handleClearCache}
                  className="text-xs font-bold px-3 flex items-center gap-1.5"
                >
                  <Eraser className="w-3.5 h-3.5" />
                  <span>Bersihkan Cache Runtime</span>
                </TijarahButton>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl border border-border-subtle bg-canvas flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-bold text-text-primary">1. Schema Guard (Idempoten)</h3>
                    <p className="text-[11px] text-text-muted mt-1">
                      Memastikan seluruh tabel ERP, kolom tambahan, trigger auth, dan index tersedia tanpa menghapus data.
                    </p>
                  </div>
                  <TijarahButton
                    type="button"
                    size="sm"
                    tijarahVariant="primary"
                    isLoading={runningMigration === "schema_guard"}
                    isDisabled={runningMigration !== null}
                    onClick={() => handleRunMigration("schema_guard")}
                    className="w-full text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Jalankan Schema Guard</span>
                  </TijarahButton>
                </div>

                <div className="p-4 rounded-xl border border-border-subtle bg-canvas flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-bold text-text-primary">2. DB Sync (Prisma Contract)</h3>
                    <p className="text-[11px] text-text-muted mt-1">
                      Menjalankan <code className="font-mono">src/scripts/db-sync.ts</code> untuk memeriksa marker &amp; pembaruan skema Prisma.
                    </p>
                  </div>
                  <TijarahButton
                    type="button"
                    size="sm"
                    tijarahVariant="secondary"
                    isLoading={runningMigration === "db_sync"}
                    isDisabled={runningMigration !== null}
                    onClick={() => handleRunMigration("db_sync")}
                    className="w-full text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <Database className="w-3.5 h-3.5" />
                    <span>Jalankan DB Sync</span>
                  </TijarahButton>
                </div>

                <div className="p-4 rounded-xl border border-border-subtle bg-canvas flex flex-col justify-between gap-3">
                  <div>
                    <h3 className="text-xs font-bold text-text-primary">3. RBAC Roles &amp; Permissions</h3>
                    <p className="text-[11px] text-text-muted mt-1">
                      Sinkronkan ulang daftar role dan izin akses standar ke database.
                    </p>
                  </div>
                  <TijarahButton
                    type="button"
                    size="sm"
                    tijarahVariant="outline"
                    isLoading={runningMigration === "rbac_seed"}
                    isDisabled={runningMigration !== null}
                    onClick={() => handleRunMigration("rbac_seed")}
                    className="w-full text-xs font-bold flex items-center justify-center gap-1.5"
                  >
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>Seed Ulang RBAC</span>
                  </TijarahButton>
                </div>
              </div>

              {migrationOutput && (
                <div className="rounded-xl border border-border-subtle bg-slate-950 text-slate-100 p-3.5 space-y-1.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-mono font-bold flex items-center gap-1.5">
                      <Terminal className="w-3.5 h-3.5 text-emerald-400" />
                      Output: {migrationOutput.mode} ({migrationOutput.durationMs} ms)
                    </span>
                    <TijarahBadge tijarahVariant={migrationOutput.success ? "success" : "danger"} className="text-[10px]">
                      {migrationOutput.success ? "SUKSES" : "GAGAL"}
                    </TijarahBadge>
                  </div>
                  <pre className="text-[11px] font-mono whitespace-pre-wrap break-words max-h-56 overflow-y-auto text-slate-300">
                    {migrationOutput.output}
                  </pre>
                </div>
              )}
            </div>

            {migrationStatus && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-3">
                  <h3 className="text-xs font-bold uppercase text-text-muted">Statistik Baris Tabel Inti</h3>
                  <div className="space-y-1.5 text-xs">
                    {migrationStatus.tableStats.map((st) => (
                      <div key={st.table} className="flex items-center justify-between py-1 border-b border-border-subtle/50 last:border-0">
                        <span className="font-mono text-text-primary">{st.table}</span>
                        <span className="font-bold font-mono">
                          {st.count >= 0 ? `${st.count} rows` : "Belum tersedia"}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-bold uppercase text-text-muted">Riwayat Folder Migrasi</h3>
                    <TijarahBadge tijarahVariant={migrationStatus.marker.exists ? "success" : "warning"} className="text-[10px]">
                      {migrationStatus.marker.exists ? "Contract Marker Aktif" : "Marker Belum Ada"}
                    </TijarahBadge>
                  </div>
                  {migrationStatus.migrationFolders.length === 0 ? (
                    <p className="text-xs text-text-muted">Tidak ada folder migrasi ditemukan.</p>
                  ) : (
                    <div className="space-y-1.5 max-h-48 overflow-y-auto text-xs font-mono">
                      {migrationStatus.migrationFolders.map((f) => (
                        <div key={f} className="px-2.5 py-1.5 rounded-lg bg-canvas border border-border-subtle/70">
                          {f}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 5: LOG ERROR SISTEM */}
        {activeTab === "errors" && (
          <AdminErrorLogsTab isEn={isEn} errorLogs={errorLogs} onRefresh={loadAll} />
        )}

        {/* TAB 6: HEALTH SERVER */}
        {activeTab === "health" && health && (
          <AdminHealthTab isEn={isEn} health={health} />
        )}

        {/* TAB WA LOGS */}
        {activeTab === "wa_logs" && (
          <AdminWaLogsTab
            isEn={isEn}
            waLogs={waLogs}
            loadingWaLogs={loadingWaLogs}
            onReload={loadWaLogs}
            onCleared={() => setWaLogs([])}
          />
        )}

        {/* TAB 5: AUDIT TRAIL */}
        {activeTab === "audit" && (
          <AdminAuditTab isEn={isEn} auditLogs={auditLogs} />
        )}
      </main>
    </div>
  );
}
