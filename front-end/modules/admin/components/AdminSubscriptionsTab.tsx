"use client";

import React, { useEffect, useMemo, useState } from "react";
import {
  CreditCard,
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { TijarahBadge } from "@/components/atom/tijarahBadge";
import { showToast } from "@/utils/toast";
import {
  adminApi,
  type AdminSubscriptionItem,
  type AdminSubscriptionPayload,
} from "../api/admin.api";

interface AdminSubscriptionsTabProps {
  isEn: boolean;
}

const CATEGORY_OPTIONS = [
  { id: "HOSTING", labelId: "Hosting & Server", labelEn: "Hosting & Server" },
  { id: "DATABASE", labelId: "Database & Storage", labelEn: "Database & Storage" },
  { id: "PAYMENT_GATEWAY", labelId: "Payment Gateway", labelEn: "Payment Gateway" },
  { id: "SHIPPING", labelId: "Kurir & Logistik", labelEn: "Shipping & Logistics" },
  { id: "MESSAGING", labelId: "Notifikasi / WA", labelEn: "Messaging / WA" },
  { id: "LIBRARY_OTHER", labelId: "Library & Lainnya", labelEn: "Library & Other" },
];

const CYCLE_LABELS: Record<string, { id: string; en: string }> = {
  MONTHLY: { id: "Bulanan", en: "Monthly" },
  YEARLY: { id: "Tahunan", en: "Yearly" },
  PAY_PER_USE: { id: "Per Transaksi", en: "Pay-as-you-go" },
  FREE: { id: "Gratis", en: "Free" },
};

const STATUS_BADGE: Record<string, "success" | "primary" | "warning" | "danger" | "secondary"> = {
  ACTIVE: "success",
  FREE_TIER: "primary",
  TRIAL: "warning",
  EXPIRING_SOON: "danger",
  INACTIVE: "secondary",
};

const EMPTY_FORM: AdminSubscriptionPayload = {
  name: "",
  category: "HOSTING",
  planName: "",
  billingCycle: "MONTHLY",
  currency: "IDR",
  costAmount: 0,
  status: "ACTIVE",
  nextBillingDate: "",
  billingUrl: "",
  notes: "",
};

export function AdminSubscriptionsTab({ isEn }: AdminSubscriptionsTabProps) {
  const [items, setItems] = useState<AdminSubscriptionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState<AdminSubscriptionPayload>(EMPTY_FORM);

  const loadItems = async () => {
    setLoading(true);
    try {
      const data = await adminApi.getSubscriptions();
      setItems(data);
    } catch (err: any) {
      showToast.error(
        isEn ? "Failed to Load" : "Gagal Memuat",
        err?.response?.data?.message || err?.message || "Gagal memuat daftar langganan."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadItems();
  }, []);

  const filtered = useMemo(() => {
    if (categoryFilter === "ALL") return items;
    return items.filter((it) => it.category === categoryFilter);
  }, [items, categoryFilter]);

  const summary = useMemo(() => {
    let monthlyIdr = 0;
    let monthlyUsd = 0;
    let paidCount = 0;
    let expiringCount = 0;

    for (const it of items) {
      if (it.status === "EXPIRING_SOON") expiringCount += 1;
      if (it.costAmount > 0 && it.status !== "INACTIVE") {
        paidCount += 1;
        const monthlyFactor = it.billingCycle === "YEARLY" ? 1 / 12 : 1;
        if (it.currency === "USD") monthlyUsd += it.costAmount * monthlyFactor;
        else monthlyIdr += it.costAmount * monthlyFactor;
      }
    }

    return {
      total: items.length,
      paidCount,
      monthlyIdr: Math.round(monthlyIdr),
      monthlyUsd: Number(monthlyUsd.toFixed(2)),
      expiringCount,
    };
  }, [items]);

  const openCreate = () => {
    setForm(EMPTY_FORM);
    setIsModalOpen(true);
  };

  const openEdit = (item: AdminSubscriptionItem) => {
    setForm({
      id: item.id,
      name: item.name,
      category: item.category,
      planName: item.planName,
      billingCycle: item.billingCycle,
      currency: item.currency,
      costAmount: item.costAmount,
      status: item.status,
      nextBillingDate: item.nextBillingDate || "",
      billingUrl: item.billingUrl || "",
      notes: item.notes || "",
    });
    setIsModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      showToast.error(
        isEn ? "Validation Error" : "Validasi Gagal",
        isEn ? "Service name is required." : "Nama layanan / library wajib diisi."
      );
      return;
    }

    setSaving(true);
    try {
      await adminApi.saveSubscription({
        ...form,
        name: form.name.trim(),
        costAmount: Number(form.costAmount || 0),
        nextBillingDate: form.nextBillingDate || null,
        billingUrl: form.billingUrl?.trim() || null,
        notes: form.notes?.trim() || null,
      });
      showToast.success(
        isEn ? "Saved" : "Tersimpan",
        isEn ? `${form.name} has been saved.` : `Layanan ${form.name} berhasil disimpan.`
      );
      setIsModalOpen(false);
      await loadItems();
    } catch (err: any) {
      showToast.error(
        isEn ? "Save Failed" : "Gagal Menyimpan",
        err?.response?.data?.message || err?.message || "Gagal menyimpan data layanan."
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (item: AdminSubscriptionItem) => {
    try {
      await adminApi.deleteSubscription(item.id);
      showToast.success(
        isEn ? "Deleted" : "Dihapus",
        `${item.name} ${isEn ? "removed" : "berhasil dihapus"}.`
      );
      await loadItems();
    } catch (err: any) {
      showToast.error(
        isEn ? "Delete Failed" : "Gagal Menghapus",
        err?.response?.data?.message || err?.message || "Gagal menghapus layanan."
      );
    }
  };

  const formatCost = (item: AdminSubscriptionItem) => {
    if (!item.costAmount) return item.billingCycle === "PAY_PER_USE" ? "Pay-per-use" : "Free";
    if (item.currency === "USD") return `$${item.costAmount.toLocaleString("en-US")}`;
    return `Rp ${item.costAmount.toLocaleString("id-ID")}`;
  };

  return (
    <div className="space-y-6">
      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="p-4 rounded-2xl border border-border-subtle bg-surface">
          <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
            {isEn ? "Tracked Services" : "Total Layanan & Library"}
          </p>
          <p className="text-2xl font-black text-text-primary mt-1">{summary.total}</p>
          <p className="text-[11px] text-text-muted mt-1">
            {summary.paidCount} {isEn ? "paid plans active" : "paket berbayar aktif"}
          </p>
        </div>

        <div className="p-4 rounded-2xl border border-border-subtle bg-surface">
          <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
            {isEn ? "Est. Monthly Cost (IDR)" : "Estimasi Biaya / Bulan (IDR)"}
          </p>
          <p className="text-2xl font-black text-primary-sage mt-1">
            Rp {summary.monthlyIdr.toLocaleString("id-ID")}
          </p>
          <p className="text-[11px] text-text-muted mt-1">
            {isEn ? "Excludes per-tx fees" : "Di luar fee per transaksi"}
          </p>
        </div>

        <div className="p-4 rounded-2xl border border-border-subtle bg-surface">
          <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
            {isEn ? "Est. Monthly Cost (USD)" : "Estimasi Biaya / Bulan (USD)"}
          </p>
          <p className="text-2xl font-black text-text-primary mt-1">${summary.monthlyUsd}</p>
          <p className="text-[11px] text-text-muted mt-1">Vercel / Render / Supabase</p>
        </div>

        <div className="p-4 rounded-2xl border border-border-subtle bg-surface">
          <p className="text-[11px] font-bold uppercase tracking-wider text-text-muted">
            {isEn ? "Expiring / Attention" : "Perlu Perpanjangan"}
          </p>
          <p className="text-2xl font-black text-status-warning mt-1">{summary.expiringCount}</p>
          <p className="text-[11px] text-text-muted mt-1">
            {isEn ? "Services marked expiring soon" : "Status segera berakhir"}
          </p>
        </div>
      </div>

      {/* Main Card */}
      <div className="p-5 rounded-2xl border border-border-subtle bg-surface space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-black text-text-primary flex items-center gap-2">
              <CreditCard className="w-4 h-4 text-primary-sage" />
              <span>
                {isEn
                  ? "Paid Services, APIs & Subscription Management"
                  : "Manajemen Layanan, API & Library Berbayar"}
              </span>
            </h2>
            <p className="text-xs text-text-muted mt-0.5">
              {isEn
                ? "Track Vercel, Render, Supabase, Xendit, Biteship, WA Gateway, and future paid subscriptions."
                : "Pantau paket langganan Vercel, Render, Supabase, Xendit, Biteship, WA Gateway, dan library berbayar lainnya."}
            </p>
          </div>

          <div className="flex items-center gap-2">
            <TijarahButton
              type="button"
              tijarahVariant="outline"
              size="sm"
              onClick={loadItems}
              isLoading={loading}
              className="text-xs font-bold flex items-center gap-1.5"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Refresh</span>
            </TijarahButton>
            <TijarahButton
              type="button"
              tijarahVariant="primary"
              size="sm"
              onClick={openCreate}
              className="text-xs font-bold flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{isEn ? "Add Service" : "Tambah Layanan"}</span>
            </TijarahButton>
          </div>
        </div>

        {/* Category Filters */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter("ALL")}
            className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
              categoryFilter === "ALL"
                ? "bg-primary-sage text-white border-primary-sage"
                : "bg-canvas text-text-muted border-border-subtle hover:text-text-primary"
            }`}
          >
            {isEn ? "All" : "Semua"} ({items.length})
          </button>
          {CATEGORY_OPTIONS.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategoryFilter(cat.id)}
              className={`px-3 py-1 rounded-lg text-xs font-semibold border transition-colors cursor-pointer ${
                categoryFilter === cat.id
                  ? "bg-primary-sage text-white border-primary-sage"
                  : "bg-canvas text-text-muted border-border-subtle hover:text-text-primary"
              }`}
            >
              {isEn ? cat.labelEn : cat.labelId}
            </button>
          ))}
        </div>

        {/* Table */}
        <div className="overflow-x-auto border border-border-subtle rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-canvas text-text-muted border-b border-border-subtle">
                <th className="py-2.5 px-3 font-bold">{isEn ? "Service / Vendor" : "Layanan / Vendor"}</th>
                <th className="py-2.5 px-3 font-bold">{isEn ? "Category" : "Kategori"}</th>
                <th className="py-2.5 px-3 font-bold">{isEn ? "Plan" : "Paket"}</th>
                <th className="py-2.5 px-3 font-bold">{isEn ? "Cost & Cycle" : "Biaya & Siklus"}</th>
                <th className="py-2.5 px-3 font-bold">{isEn ? "Renewal" : "Jatuh Tempo"}</th>
                <th className="py-2.5 px-3 font-bold">Status</th>
                <th className="py-2.5 px-3 font-bold text-right">{isEn ? "Actions" : "Aksi"}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border-subtle">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-text-muted">
                    {loading
                      ? isEn ? "Loading..." : "Memuat data..."
                      : isEn ? "No services in this category." : "Belum ada layanan pada kategori ini."}
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const catMeta = CATEGORY_OPTIONS.find((c) => c.id === item.category);
                  const cycleMeta = CYCLE_LABELS[item.billingCycle];
                  return (
                    <tr key={item.id} className="hover:bg-canvas/50 transition-colors">
                      <td className="py-3 px-3 max-w-[260px]">
                        <p className="font-bold text-text-primary">{item.name}</p>
                        {item.notes && (
                          <p className="text-[11px] text-text-muted line-clamp-2 mt-0.5">{item.notes}</p>
                        )}
                      </td>
                      <td className="py-3 px-3 text-text-secondary">
                        {catMeta ? (isEn ? catMeta.labelEn : catMeta.labelId) : item.category}
                      </td>
                      <td className="py-3 px-3 font-medium text-text-primary">{item.planName}</td>
                      <td className="py-3 px-3">
                        <span className="font-bold text-primary-sage">{formatCost(item)}</span>
                        <span className="block text-[10px] text-text-muted">
                          {cycleMeta ? (isEn ? cycleMeta.en : cycleMeta.id) : item.billingCycle}
                        </span>
                      </td>
                      <td className="py-3 px-3 text-text-muted font-mono">
                        {item.nextBillingDate || "-"}
                      </td>
                      <td className="py-3 px-3">
                        <TijarahBadge tijarahVariant={STATUS_BADGE[item.status] || "secondary"}>
                          {item.status.replace(/_/g, " ")}
                        </TijarahBadge>
                      </td>
                      <td className="py-3 px-3">
                        <div className="flex items-center justify-end gap-1.5">
                          {item.billingUrl && (
                            <a
                              href={item.billingUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              title={isEn ? "Open Vendor Dashboard" : "Buka Dashboard Billing"}
                              className="p-1.5 rounded-lg border border-border-subtle bg-canvas hover:border-primary-sage text-text-muted hover:text-primary-sage transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5" />
                            </a>
                          )}
                          <button
                            type="button"
                            onClick={() => openEdit(item)}
                            title={isEn ? "Edit" : "Ubah"}
                            className="p-1.5 rounded-lg border border-border-subtle bg-canvas hover:border-primary-sage text-text-muted hover:text-primary-sage transition-colors cursor-pointer"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDelete(item)}
                            title={isEn ? "Delete" : "Hapus"}
                            className="p-1.5 rounded-lg border border-border-subtle bg-canvas hover:border-status-danger text-text-muted hover:text-status-danger transition-colors cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-lg rounded-2xl border border-border-subtle bg-surface p-5 space-y-4 shadow-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-border-subtle pb-3">
              <h3 className="text-sm font-black text-text-primary">
                {form.id
                  ? isEn ? `Edit ${form.name}` : `Edit Layanan: ${form.name}`
                  : isEn ? "Add Paid Service / Library" : "Tambah Layanan / Library Berbayar"}
              </h3>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1 rounded-lg text-text-muted hover:text-text-primary cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-text-primary block mb-1">
                    {isEn ? "Service Name *" : "Nama Layanan / Vendor *"}
                  </label>
                  <input
                    type="text"
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Contoh: Vercel / Render / Xendit"
                    className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-text-primary focus:border-primary-sage focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-text-primary block mb-1">
                    {isEn ? "Category" : "Kategori"}
                  </label>
                  <select
                    value={form.category}
                    onChange={(e) => setForm((p) => ({ ...p, category: e.target.value }))}
                    className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-text-primary focus:border-primary-sage focus:outline-none"
                  >
                    {CATEGORY_OPTIONS.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {isEn ? cat.labelEn : cat.labelId}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-text-primary block mb-1">
                    {isEn ? "Plan Name" : "Nama Paket / Tier"}
                  </label>
                  <input
                    type="text"
                    value={form.planName}
                    onChange={(e) => setForm((p) => ({ ...p, planName: e.target.value }))}
                    placeholder="Contoh: Pro / Starter / Pay-as-you-go"
                    className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-text-primary focus:border-primary-sage focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-text-primary block mb-1">Status</label>
                  <select
                    value={form.status}
                    onChange={(e) => setForm((p) => ({ ...p, status: e.target.value }))}
                    className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-text-primary focus:border-primary-sage focus:outline-none"
                  >
                    <option value="ACTIVE">ACTIVE</option>
                    <option value="FREE_TIER">FREE TIER</option>
                    <option value="TRIAL">TRIAL</option>
                    <option value="EXPIRING_SOON">EXPIRING SOON</option>
                    <option value="INACTIVE">INACTIVE</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="font-bold text-text-primary block mb-1">
                    {isEn ? "Currency" : "Mata Uang"}
                  </label>
                  <select
                    value={form.currency}
                    onChange={(e) => setForm((p) => ({ ...p, currency: e.target.value }))}
                    className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-text-primary focus:border-primary-sage focus:outline-none"
                  >
                    <option value="IDR">IDR (Rp)</option>
                    <option value="USD">USD ($)</option>
                  </select>
                </div>
                <div>
                  <label className="font-bold text-text-primary block mb-1">
                    {isEn ? "Cost" : "Biaya"}
                  </label>
                  <input
                    type="number"
                    min={0}
                    step="any"
                    value={form.costAmount}
                    onChange={(e) => setForm((p) => ({ ...p, costAmount: Number(e.target.value) }))}
                    className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-text-primary focus:border-primary-sage focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-text-primary block mb-1">
                    {isEn ? "Cycle" : "Siklus"}
                  </label>
                  <select
                    value={form.billingCycle}
                    onChange={(e) => setForm((p) => ({ ...p, billingCycle: e.target.value }))}
                    className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-text-primary focus:border-primary-sage focus:outline-none"
                  >
                    <option value="MONTHLY">{isEn ? "Monthly" : "Bulanan"}</option>
                    <option value="YEARLY">{isEn ? "Yearly" : "Tahunan"}</option>
                    <option value="PAY_PER_USE">{isEn ? "Pay-as-you-go" : "Per Transaksi"}</option>
                    <option value="FREE">{isEn ? "Free" : "Gratis"}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="font-bold text-text-primary block mb-1">
                    {isEn ? "Next Billing Date" : "Tanggal Jatuh Tempo"}
                  </label>
                  <input
                    type="date"
                    value={form.nextBillingDate || ""}
                    onChange={(e) => setForm((p) => ({ ...p, nextBillingDate: e.target.value }))}
                    className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-text-primary focus:border-primary-sage focus:outline-none"
                  />
                </div>
                <div>
                  <label className="font-bold text-text-primary block mb-1">
                    {isEn ? "Billing Dashboard URL" : "URL Dashboard Billing"}
                  </label>
                  <input
                    type="url"
                    value={form.billingUrl || ""}
                    onChange={(e) => setForm((p) => ({ ...p, billingUrl: e.target.value }))}
                    placeholder="https://..."
                    className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-text-primary focus:border-primary-sage focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="font-bold text-text-primary block mb-1">
                  {isEn ? "Notes / PIC / Quota" : "Catatan / Limit / PIC"}
                </label>
                <textarea
                  rows={2}
                  value={form.notes || ""}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  placeholder={isEn ? "Usage notes, limits, or owner account..." : "Catatan kuota, limit free tier, atau akun pemilik..."}
                  className="w-full rounded-xl border border-border-subtle bg-canvas px-3 py-2 text-text-primary focus:border-primary-sage focus:outline-none"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-border-subtle">
                <TijarahButton
                  type="button"
                  tijarahVariant="outline"
                  size="sm"
                  onClick={() => setIsModalOpen(false)}
                >
                  {isEn ? "Cancel" : "Batal"}
                </TijarahButton>
                <TijarahButton
                  type="submit"
                  tijarahVariant="primary"
                  size="sm"
                  isLoading={saving}
                >
                  {isEn ? "Save" : "Simpan"}
                </TijarahButton>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
