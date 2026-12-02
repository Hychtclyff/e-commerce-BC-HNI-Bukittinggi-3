"use client";

import React, { useState, useEffect, useCallback } from "react";
import { Settings, Save, ShieldCheck, Image as ImageIcon, Trash2, Plus } from "lucide-react";
import { storeApi } from "../../../api/store.api";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { TijarahBadge } from "@/components/atom/tijarahBadge";
import { TijarahAsyncSelect } from "@/components/atom/TijarahAsyncSelect";
import { MediaUploader } from "@/modules/media/components/MediaUploader";
import { showToast } from "@/utils/toast";

export function StoreSettingsPanel() {
  const [storeName, setStoreName] = useState("BC HNI Bukittinggi 3");
  const [storeTagline, setStoreTagline] = useState("Pusat Produk Halal & Herbal Terpercaya");
  const [isOpen, setIsOpen] = useState(true);
  const [taxRatePercent, setTaxRatePercent] = useState("0");
  const [serviceFee, setServiceFee] = useState("0");
  const [minOrderAmount, setMinOrderAmount] = useState("0");
  const [autoCancelMinutes, setAutoCancelMinutes] = useState("1440");
  const [saving, setSaving] = useState(false);

  const [roles, setRoles] = useState<any[]>([]);
  const [permissions, setPermissions] = useState<any[]>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<string>("");
  const [savingRole, setSavingRole] = useState(false);

  // Landing Page Asset Management (#BUG-84D4E522)
  const [landingAssets, setLandingAssets] = useState<any[]>([]);
  const [assetPageKey, setAssetPageKey] = useState("home_hero");
  const [assetTitle, setAssetTitle] = useState("");
  const [assetDesktopUrl, setAssetDesktopUrl] = useState("");
  const [assetMobileUrl, setAssetMobileUrl] = useState("");
  const [savingAsset, setSavingAsset] = useState(false);

  const loadLandingAssets = useCallback(async () => {
    try {
      const list = await storeApi.getLandingAssets();
      setLandingAssets(list);
    } catch {
      // ignore if user lacks permission
    }
  }, []);

  const loadRbac = useCallback(async () => {
    try {
      const [rList, pList] = await Promise.all([
        storeApi.getRbacRoles(),
        storeApi.getRbacPermissions(),
      ]);
      setRoles(rList);
      setPermissions(pList);
      if (rList.length > 0 && !selectedRoleId) {
        setSelectedRoleId(rList[0].id);
      }
    } catch {
      // ignore if user lacks permission
    }
  }, [selectedRoleId]);

  useEffect(() => {
    storeApi
      .getStoreSettings()
      .then((s: any) => {
        if (!s) return;
        if (s.storeName) setStoreName(s.storeName);
        if (s.storeTagline) setStoreTagline(s.storeTagline);
        if (typeof s.isOpen === "boolean") setIsOpen(s.isOpen);
        if (s.taxRatePercent !== undefined) setTaxRatePercent(String(s.taxRatePercent));
        if (s.serviceFee !== undefined) setServiceFee(String(s.serviceFee));
        if (s.minOrderAmount !== undefined) setMinOrderAmount(String(s.minOrderAmount));
        if (s.autoCancelMinutes !== undefined) setAutoCancelMinutes(String(s.autoCancelMinutes));
      })
      .catch(() => {});
    loadRbac();
    loadLandingAssets();
  }, [loadRbac, loadLandingAssets]);

  const measureImageDimensions = (url: string): Promise<{ width: number; height: number } | null> =>
    new Promise((resolve) => {
      if (!url) return resolve(null);
      const img = new window.Image();
      img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
      img.onerror = () => resolve(null);
      img.src = url;
    });

  const handleSaveLandingAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assetTitle.trim() || !assetDesktopUrl.trim()) {
      showToast.error("Data Belum Lengkap", "Judul dan URL gambar desktop wajib diisi.");
      return;
    }
    setSavingAsset(true);
    try {
      const [deskDim, mobDim] = await Promise.all([
        measureImageDimensions(assetDesktopUrl.trim()),
        assetMobileUrl.trim() ? measureImageDimensions(assetMobileUrl.trim()) : Promise.resolve(null),
      ]);

      if (deskDim) {
        if (deskDim.width <= deskDim.height) {
          showToast.error(
            "Orientasi Salah (Desktop)",
            `Hero Desktop wajib Landscape (lebar > tinggi). Terdeteksi: ${deskDim.width}x${deskDim.height}px.`
          );
          setSavingAsset(false);
          return;
        }
        if (deskDim.width < 1200 || deskDim.height < 500) {
          showToast.error(
            "Resolusi Terlalu Kecil (Desktop)",
            `Minimum resolusi Desktop Hero adalah 1200x500px. Terdeteksi: ${deskDim.width}x${deskDim.height}px.`
          );
          setSavingAsset(false);
          return;
        }
      }

      if (mobDim) {
        if (mobDim.height < mobDim.width) {
          showToast.error(
            "Orientasi Salah (Mobile)",
            `Hero Mobile wajib Portrait (tinggi >= lebar). Terdeteksi: ${mobDim.width}x${mobDim.height}px.`
          );
          setSavingAsset(false);
          return;
        }
        if (mobDim.width < 600 || mobDim.height < 700) {
          showToast.error(
            "Resolusi Terlalu Kecil (Mobile)",
            `Minimum resolusi Mobile Portrait adalah 600x700px. Terdeteksi: ${mobDim.width}x${mobDim.height}px.`
          );
          setSavingAsset(false);
          return;
        }
      }

      await storeApi.saveLandingAsset({
        pageKey: assetPageKey,
        title: assetTitle.trim(),
        desktopUrl: assetDesktopUrl.trim(),
        mobileUrl: assetMobileUrl.trim() || null,
        desktopWidth: deskDim?.width,
        desktopHeight: deskDim?.height,
        mobileWidth: mobDim?.width,
        mobileHeight: mobDim?.height,
        isActive: true,
      });

      showToast.success("Asset Disimpan", "Asset landing page berhasil disimpan ke database.");
      setAssetTitle("");
      setAssetDesktopUrl("");
      setAssetMobileUrl("");
      loadLandingAssets();
    } catch (err: any) {
      showToast.error("Gagal Menyimpan Asset", err?.response?.data?.message || err?.message);
    } finally {
      setSavingAsset(false);
    }
  };

  const handleDeleteLandingAsset = async (id: string) => {
    try {
      await storeApi.deleteLandingAsset(id);
      showToast.success("Asset Dihapus", "Asset landing page berhasil dihapus.");
      loadLandingAssets();
    } catch (err: any) {
      showToast.error("Gagal Menghapus", err?.message);
    }
  };

  const activeRole = roles.find((r) => r.id === selectedRoleId);

  const handleTogglePermission = async (permCode: string) => {
    if (!activeRole) return;
    const currentPerms: string[] = Array.isArray(activeRole.permissions) ? activeRole.permissions : [];
    const nextPerms = currentPerms.includes(permCode)
      ? currentPerms.filter((p) => p !== permCode)
      : [...currentPerms, permCode];

    setSavingRole(true);
    try {
      await storeApi.updateRolePermissions(activeRole.id, nextPerms);
      setRoles((prev) =>
        prev.map((r) => (r.id === activeRole.id ? { ...r, permissions: nextPerms } : r))
      );
      showToast.success("Permission Diperbarui", `Role ${activeRole.displayName} diperbarui.`);
    } catch (err: any) {
      showToast.error("Gagal", err?.message || "Tidak dapat memperbarui permission.");
    } finally {
      setSavingRole(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await storeApi.updateStoreSettings({
        storeName,
        storeTagline,
        isOpen,
        taxRatePercent: Number(taxRatePercent || 0),
        serviceFee: Number(serviceFee || 0),
        minOrderAmount: Number(minOrderAmount || 0),
        autoCancelMinutes: Number(autoCancelMinutes || 1440),
      });
      showToast.success("Pengaturan Disimpan", "Konfigurasi toko berhasil diperbarui.");
    } catch (err: any) {
      showToast.error("Gagal", err?.message || "Tidak dapat menyimpan pengaturan toko.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-8 w-full">
    <form onSubmit={handleSave} className="w-full space-y-6">
      <div>
        <h2 className="text-lg font-bold text-text-primary flex items-center gap-2">
          <Settings className="w-5 h-5 text-primary-sage" />
          <span>Pengaturan Toko Terpusat</span>
        </h2>
        <p className="text-xs text-text-muted">
          Atur identitas outlet, status buka/tutup toko, pajak/biaya layanan, dan batas waktu kedaluwarsa pesanan.
        </p>
      </div>

      <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-1">
            <label className="text-xs font-semibold text-text-primary">Nama Toko / Outlet</label>
            <input
              type="text"
              value={storeName}
              onChange={(e) => setStoreName(e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs text-text-primary"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-semibold text-text-primary">Tagline Toko</label>
            <input
              type="text"
              value={storeTagline}
              onChange={(e) => setStoreTagline(e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs text-text-primary"
            />
          </div>
        </div>

        <div className="flex items-center justify-between p-3 rounded-xl bg-canvas border border-border-subtle">
          <div>
            <p className="text-xs font-bold text-text-primary">Status Operasional Toko</p>
            <p className="text-[11px] text-text-muted">Aktifkan untuk menerima pesanan online baru.</p>
          </div>
          <input
            type="checkbox"
            checked={isOpen}
            onChange={(e) => setIsOpen(e.target.checked)}
            className="w-4 h-4 accent-primary-sage cursor-pointer"
          />
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-text-muted">Pajak (%)</label>
            <input
              type="number"
              min={0}
              step="0.1"
              value={taxRatePercent}
              onChange={(e) => setTaxRatePercent(e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs text-text-primary font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-text-muted">Biaya Layanan (Rp)</label>
            <input
              type="number"
              min={0}
              value={serviceFee}
              onChange={(e) => setServiceFee(e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs text-text-primary font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-text-muted">Min. Order (Rp)</label>
            <input
              type="number"
              min={0}
              value={minOrderAmount}
              onChange={(e) => setMinOrderAmount(e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs text-text-primary font-mono"
            />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-semibold text-text-muted">Auto-Cancel (Menit)</label>
            <input
              type="number"
              min={30}
              value={autoCancelMinutes}
              onChange={(e) => setAutoCancelMinutes(e.target.value)}
              className="w-full rounded-lg border border-border-subtle bg-canvas px-3 py-2 text-xs text-text-primary font-mono"
            />
          </div>
        </div>

        <TijarahButton
          type="submit"
          tijarahVariant="primary"
          isLoading={saving}
          className="font-bold text-xs px-5 py-2.5 flex items-center gap-1.5"
        >
          <Save className="w-3.5 h-3.5" /> Simpan Pengaturan
        </TijarahButton>
      </div>
    </form>

    {/* Matriks Role & Permission (RBAC) */}
    {roles.length > 0 && (
      <div className="space-y-4">
        <div>
          <h3 className="text-base font-bold text-text-primary flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-primary-sage" />
            <span>Matriks Role & Permission (RBAC)</span>
          </h3>
          <p className="text-xs text-text-muted">
            Kelola hak akses setiap role terhadap modul ERP dan Storefront dari database.
          </p>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4 space-y-2">
            {roles.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => setSelectedRoleId(r.id)}
                className={`w-full text-left rounded-xl border p-3 transition-colors cursor-pointer ${
                  r.id === selectedRoleId
                    ? "border-primary-sage bg-primary-sage/10"
                    : "border-border-subtle bg-surface hover:bg-canvas"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-text-primary">{r.displayName}</span>
                  <TijarahBadge tijarahVariant="secondary">{r.userCount || 0} user</TijarahBadge>
                </div>
                <p className="text-[11px] text-text-muted mt-0.5 line-clamp-2">{r.description}</p>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8 rounded-2xl border border-border-subtle bg-surface p-4 space-y-3">
            {activeRole && (
              <>
                <div className="flex items-center justify-between border-b border-border-subtle pb-2.5">
                  <div>
                    <p className="text-sm font-bold text-text-primary">{activeRole.displayName}</p>
                    <p className="text-[11px] font-mono text-text-muted">role: {activeRole.name}</p>
                  </div>
                  <TijarahBadge tijarahVariant="primary">
                    {Array.isArray(activeRole.permissions) ? activeRole.permissions.length : 0} izin aktif
                  </TijarahBadge>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {permissions.map((perm) => {
                    const checked =
                      Array.isArray(activeRole.permissions) &&
                      activeRole.permissions.includes(perm.code);
                    return (
                      <label
                        key={perm.id}
                        className={`flex items-start gap-2.5 p-2.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                          checked
                            ? "border-primary-sage/40 bg-primary-sage/5"
                            : "border-border-subtle bg-canvas/50"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          disabled={savingRole}
                          onChange={() => handleTogglePermission(perm.code)}
                          className="mt-0.5 accent-primary-sage cursor-pointer"
                        />
                        <div className="min-w-0">
                          <div className="font-mono font-bold text-[11px] text-text-primary">
                            {perm.code}
                          </div>
                          <div className="text-[11px] text-text-muted leading-snug">
                            {perm.description}
                          </div>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    )}

      {/* Manajemen Asset Landing Page (Hero & Banner Dinamis) */}
      <div className="bg-surface border border-border-subtle rounded-2xl p-6 space-y-5">
        <div className="flex items-center justify-between flex-wrap gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-primary-sage/10 text-primary-sage flex items-center justify-center">
              <ImageIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-text-primary">Manajemen Asset Landing Page</h2>
              <p className="text-xs text-text-muted">
                Aturan dimensi: Desktop Hero wajib <strong>Landscape</strong> (min 1200x500px), Mobile opsional wajib <strong>Portrait</strong> (min 600x700px).
              </p>
            </div>
          </div>
        </div>

        <form onSubmit={handleSaveLandingAsset} className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-canvas border border-border-subtle">
          <div>
            <label className="text-xs font-semibold text-text-primary block mb-1">Halaman Target</label>
            <TijarahAsyncSelect
              aria-label="Halaman Target"
              value={assetPageKey}
              onChange={(key) => setAssetPageKey(key || "home_hero")}
              placeholder="Pilih halaman target..."
              searchPlaceholder="Cari halaman target (mis. hero, faq, about)..."
              options={[
                { id: "home_hero", label: "Hero Beranda (home_hero)", keywords: "beranda home hero banner utama" },
                { id: "landing_faq", label: "Gambar FAQ Beranda (landing_faq)", keywords: "faq beranda tanya jawab" },
                { id: "about_hero", label: "Hero Tentang Kami (about_hero)", keywords: "tentang about hero" },
                { id: "about_outlet", label: "Foto Outlet Tentang Kami (about_outlet)", keywords: "outlet foto gerai" },
                { id: "products_hero", label: "Banner Halaman Produk (products_hero)", keywords: "produk katalog banner" },
                { id: "news_hero", label: "Hero Berita & Edukasi (news_hero)", keywords: "berita artikel edukasi" },
                { id: "contact_hero", label: "Hero Halaman Kontak (contact_hero)", keywords: "kontak hubungi kami" },
              ]}
            />
          </div>
          <div>
            <label className="text-xs font-semibold text-text-primary">Judul / Label Asset</label>
            <input
              value={assetTitle}
              onChange={(e) => setAssetTitle(e.target.value)}
              placeholder="Contoh: Banner Utama Ramadan BC3"
              className="mt-1 w-full px-3 py-2 rounded-xl border border-border-subtle bg-surface text-sm"
            />
          </div>
          <div>
            <MediaUploader
              value={assetDesktopUrl}
              onChange={(url) => setAssetDesktopUrl(url)}
              category="GENERAL"
              entityId={`landing_${assetPageKey}_desktop`}
              accept="image"
              label="Gambar Desktop (Landscape, min 1200x500)"
              helperText="Upload gambar Landscape atau tempel URL."
              allowManualUrl
              compact
            />
          </div>
          <div>
            <MediaUploader
              value={assetMobileUrl}
              onChange={(url) => setAssetMobileUrl(url)}
              category="GENERAL"
              entityId={`landing_${assetPageKey}_mobile`}
              accept="image"
              label="Gambar Mobile (Portrait, min 600x700 - Opsional)"
              helperText="Upload gambar Portrait atau kosongkan untuk ikuti Desktop."
              allowManualUrl
              compact
            />
          </div>
          <div className="sm:col-span-2 flex justify-end">
            <TijarahButton
              type="submit"
              tijarahVariant="primary"
              size="sm"
              isLoading={savingAsset}
              className="text-xs font-bold flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Simpan Asset Landing Page</span>
            </TijarahButton>
          </div>
        </form>

        {landingAssets.length > 0 && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {landingAssets.map((a) => (
              <div key={a.id} className="p-3 rounded-xl border border-border-subtle bg-canvas/50 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={a.desktopUrl}
                    alt={a.altText || a.title}
                    className="w-16 h-10 rounded-lg object-cover border border-border-subtle shrink-0"
                  />
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-text-primary truncate">{a.title}</p>
                    <p className="text-[10px] text-text-muted font-mono">
                      {a.pageKey}
                      {a.desktopWidth && a.desktopHeight ? ` • ${a.desktopWidth}x${a.desktopHeight}` : ""}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => handleDeleteLandingAsset(a.id)}
                  className="p-1.5 rounded-lg text-status-danger hover:bg-status-danger/10 transition-colors cursor-pointer shrink-0"
                  title="Hapus Asset"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
