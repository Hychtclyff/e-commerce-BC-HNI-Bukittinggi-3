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
} from "lucide-react";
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
  AdminUserItem,
} from "../api/admin.api";

type AdminTab = "assets" | "configs" | "users" | "health";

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
  const [activeTab, setActiveTab] = useState<AdminTab | "audit">("assets");
  const [loading, setLoading] = useState(true);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);

  const [assets, setAssets] = useState<SystemAssetItem[]>([]);
  const [configs, setConfigs] = useState<SystemConfigItem[]>([]);
  const [configDraft, setConfigDraft] = useState<Record<string, string>>({});
  const [users, setUsers] = useState<AdminUserItem[]>([]);
  const [userSearch, setUserSearch] = useState("");
  const [health, setHealth] = useState<ServerHealthStatus | null>(null);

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
      const [a, c, u, h, logsRes] = await Promise.all([
        adminApi.getAssets().catch(() => []),
        adminApi.getConfigs().catch(() => []),
        adminApi.getUsers().catch(() => []),
        adminApi.getHealth().catch(() => null),
        apiClient.get("/store/audit-logs?limit=50").then((r) => r.data?.data || []).catch(() => []),
      ]);
      setAssets(a);
      setConfigs(c);
      const draft: Record<string, string> = {};
      c.forEach((item) => {
        draft[item.key] = item.value || "";
      });
      setConfigDraft(draft);
      setUsers(u);
      setHealth(h);
      setAuditLogs(Array.isArray(logsRes) ? logsRes : []);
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

  const handleUpdateUser = async (
    userId: string,
    patch: { userType?: string; position?: string; isActive?: boolean }
  ) => {
    setSavingUserId(userId);
    try {
      const updated = await adminApi.updateUser(userId, patch);
      setUsers((prev) => prev.map((u) => (u.id === userId ? updated : u)));
      showToast.success("Akses Diperbarui", `Data ${updated.fullName} berhasil disimpan.`);
    } catch (err: any) {
      showToast.error("Gagal", err?.message || "Gagal memperbarui akses user.");
    } finally {
      setSavingUserId(null);
    }
  };

  const filteredUsers = users.filter((u) => {
    const q = userSearch.trim().toLowerCase();
    if (!q) return true;
    return `${u.fullName} ${u.email} ${u.userType} ${u.position || ""}`
      .toLowerCase()
      .includes(q);
  });

  return (
    <div className="min-h-screen bg-canvas text-text-primary">
      <header className="bg-surface border-b border-border-subtle sticky top-0 z-30 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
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

      <main className="max-w-7xl mx-auto p-4 sm:p-6 space-y-6">
        {/* Tabs */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: "assets" as const, label: isEn ? "Assets & Logos" : "Asset & Logo", icon: <ImageIcon className="w-4 h-4" /> },
            { id: "configs" as const, label: isEn ? "Centralized API & Config" : "API & Config Terpusat", icon: <KeyRound className="w-4 h-4" /> },
            { id: "users" as const, label: isEn ? "Users, Roles & Positions" : "User, Role & Position", icon: <Users className="w-4 h-4" /> },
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
                    onClick={async (e) => {
                      e.stopPropagation();
                      await adminApi.deleteAsset(item.id);
                      await loadAll();
                    }}
                    className="p-1.5 rounded-lg text-status-danger hover:bg-status-danger/10"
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

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {configs.map((cfg) => {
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

        {/* TAB 3: USER, ROLE & POSITION */}
        {activeTab === "users" && (
          <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-bold text-text-primary">
                  Manajemen User, Role &amp; Position
                </h2>
                <p className="text-xs text-text-muted">
                  Atur role akses sistem, posisi/jabatan operasional, serta status aktif akun.
                </p>
              </div>
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Cari nama, email, role, atau posisi..."
                className="w-full sm:w-72 h-9 px-3 rounded-lg border border-border-subtle bg-canvas text-xs"
              />
            </div>

            <div className="space-y-2.5">
              {filteredUsers.map((u) => (
                <div
                  key={u.id}
                  className="p-3.5 rounded-xl border border-border-subtle bg-canvas grid grid-cols-1 lg:grid-cols-12 gap-3 items-center"
                >
                  <div className="lg:col-span-4 min-w-0">
                    <p className="text-xs font-bold text-text-primary truncate">{u.fullName}</p>
                    <p className="text-[11px] text-text-muted truncate">{u.email}</p>
                    {u.phoneNumber && (
                      <p className="text-[10px] text-text-muted font-mono">{u.phoneNumber}</p>
                    )}
                  </div>
                  <div className="lg:col-span-3">
                    <label className="text-[10px] text-text-muted block mb-1">Role</label>
                    <TijarahAsyncSelect
                      value={u.userType}
                      disabled={savingUserId === u.id}
                      onChange={(val) => handleUpdateUser(u.id, { userType: val })}
                      options={USER_TYPE_OPTIONS}
                    />
                  </div>
                  <div className="lg:col-span-3">
                    <label className="text-[10px] text-text-muted block mb-1">Position / Jabatan</label>
                    <TijarahAsyncSelect
                      value={u.position || ""}
                      placeholder="Pilih jabatan..."
                      disabled={savingUserId === u.id}
                      onChange={(val) => handleUpdateUser(u.id, { position: val })}
                      options={POSITION_OPTIONS}
                    />
                  </div>
                  <div className="lg:col-span-2 flex items-center justify-end gap-2">
                    <TijarahButton
                      type="button"
                      size="sm"
                      tijarahVariant={u.isActive ? "success" : "danger"}
                      isLoading={savingUserId === u.id}
                      onClick={() => handleUpdateUser(u.id, { isActive: !u.isActive })}
                      className="text-[11px] h-8 px-3 font-bold"
                    >
                      {u.isActive ? "Aktif" : "Nonaktif"}
                    </TijarahButton>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 4: HEALTH SERVER */}
        {activeTab === "health" && health && (
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="p-5 rounded-2xl border border-border-subtle bg-surface space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-text-muted uppercase">
                <Server className="w-4 h-4 text-primary-sage" />
                <span>Runtime Server</span>
              </div>
              <div className="flex items-center gap-2">
                {health.status === "HEALTHY" ? (
                  <CheckCircle2 className="w-5 h-5 text-status-success" />
                ) : (
                  <AlertTriangle className="w-5 h-5 text-status-warning" />
                )}
                <span className="text-lg font-black">{health.status}</span>
              </div>
              <p className="text-xs text-text-muted">
                Env: <strong>{health.nodeEnv}</strong> • Uptime: <strong>{health.uptimeSeconds}s</strong>
              </p>
              <p className="text-xs text-text-muted">
                Heap: {health.memory.heapUsedMb}MB / {health.memory.heapTotalMb}MB (RSS {health.memory.rssMb}MB)
              </p>
            </div>

            <div className="p-5 rounded-2xl border border-border-subtle bg-surface space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-text-muted uppercase">
                <Database className="w-4 h-4 text-primary-sage" />
                <span>Database PostgreSQL</span>
              </div>
              <p className="text-lg font-black text-status-success">
                {health.database.connected ? "TERHUBUNG" : "TERPUTUS"}
              </p>
              <p className="text-xs text-text-muted">
                Latency Query: <strong className="font-mono">{health.database.latencyMs} ms</strong>
              </p>
            </div>

            <div className="p-5 rounded-2xl border border-border-subtle bg-surface space-y-2">
              <div className="flex items-center gap-2 text-xs font-bold text-text-muted uppercase">
                <KeyRound className="w-4 h-4 text-primary-sage" />
                <span>Status Integrasi Eksternal</span>
              </div>
              <div className="space-y-1.5 text-xs">
                <p className="flex justify-between">
                  <span>Biteship API:</span>
                  <strong>{health.integrations.biteshipConfigured ? (isEn ? "✅ Active" : "✅ Aktif") : (isEn ? "⚠️ Not Set" : "⚠️ Belum Diatur")}</strong>
                </p>
                <p className="flex justify-between">
                  <span>Xendit Payment:</span>
                  <strong>{health.integrations.xenditConfigured ? (isEn ? "✅ Active" : "✅ Aktif") : (isEn ? "⚠️ Not Set" : "⚠️ Belum Diatur")}</strong>
                </p>
                <p className="flex justify-between">
                  <span>HSIS HNI API:</span>
                  <strong>{health.integrations.hsisConfigured ? (isEn ? "✅ Active" : "✅ Aktif") : (isEn ? "⚠️ Not Set" : "⚠️ Belum Diatur")}</strong>
                </p>
                <p className="flex justify-between">
                  <span>Origin Postal:</span>
                  <strong className="font-mono">{health.integrations.originPostalCode}</strong>
                </p>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: AUDIT TRAIL */}
        {activeTab === "audit" && (
          <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-text-primary">
                {isEn ? "System & Store Activity Audit Trail" : "Audit Aktivitas Sistem & Gerai"}
              </h2>
              <p className="text-xs text-text-muted">
                {isEn
                  ? "Latest 50 administrative and fulfillment actions recorded by the system."
                  : "50 aktivitas administratif dan pengiriman terbaru yang tercatat oleh sistem."}
              </p>
            </div>
            {auditLogs.length === 0 ? (
              <p className="text-xs text-text-muted py-4 text-center">
                {isEn ? "No audit logs recorded yet." : "Belum ada catatan aktivitas."}
              </p>
            ) : (
              <div className="space-y-2 max-h-[520px] overflow-y-auto">
                {auditLogs.map((log: any, idx: number) => (
                  <div key={log.id || idx} className="p-3 rounded-xl border border-border-subtle bg-canvas text-xs flex flex-wrap items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="font-bold text-text-primary">{log.action || log.event || "ACTION"}</span>
                      <span className="text-text-muted ml-2">{log.description || log.details || ""}</span>
                    </div>
                    <span className="text-[10px] font-mono text-text-muted">
                      {log.actorName || log.userId || "SYSTEM"} •{" "}
                      {log.createdAt ? new Date(log.createdAt).toLocaleString(isEn ? "en-US" : "id-ID") : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
