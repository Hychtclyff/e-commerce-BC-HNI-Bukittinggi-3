"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useLocale } from "next-intl";
import {
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  RefreshCw,
  Globe,
  Plus,
  Trash2,
  UserCheck,
  AlertTriangle,
} from "lucide-react";
import apiClient from "@/lib/axios/client";
import { TijarahCard } from "@/components/atom/tijarahCard";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { TijarahBadge } from "@/components/atom/tijarahBadge";
import { TijarahInput } from "@/components/atom/tijarahInput";
import { TijarahAsyncSelect } from "@/components/atom/TijarahAsyncSelect";
import { showToast } from "@/utils/toast";

interface HniVerificationItem {
  id: string;
  userId: string;
  hniMemberId: string;
  hniMemberName: string;
  uplineName?: string;
  rank?: string;
  rankMarketing?: string;
  isVerified: boolean;
  submittedPhone?: string | null;
  verificationStatus: "PENDING_VERIFICATION" | "VERIFIED" | "REJECTED" | string;
  verificationNotes?: string | null;
  updatedAt: string;
  userFullName: string;
  userEmail: string;
  userPhone?: string;
}

interface HsisCandidate {
  hniMemberId: string;
  hniMemberName: string;
  phone?: string;
  rank?: string;
  tier?: string;
  uplineName?: string;
}

function normalizeHsisRows(resData: any): HsisCandidate[] {
  const payload = resData?.data ?? resData;
  let list: any[] = [];
  if (Array.isArray(payload?.rows)) list = payload.rows;
  else if (Array.isArray(payload?.data?.rows)) list = payload.data.rows;
  else if (Array.isArray(payload?.data)) list = payload.data;
  else if (Array.isArray(payload)) list = payload;
  else if (payload && (payload.ci || payload.cn || payload.hniMemberId)) list = [payload];

  return list
    .map((r: any) => ({
      hniMemberId: String(r.ci || r.hniMemberId || r.id || "").trim(),
      hniMemberName: String(r.cn || r.hniMemberName || r.name || "").trim(),
      phone: String(r.t || r.mp || r.phone || "").trim(),
      rank: String(r.ts || r.rank || "A").trim(),
      tier: String(r.ds || r.tier || "AB").trim(),
      uplineName: String(r.np || r.un || r.uplineName || "").trim(),
    }))
    .filter((c) => c.hniMemberId || c.hniMemberName);
}

export function HniVerificationPanel({ onChanged }: { onChanged?: () => void }) {
  const locale = useLocale();
  const isEn = locale === "en";

  const [verifications, setVerifications] = useState<HniVerificationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [statusFilter, setStatusFilter] = useState<string>("ALL");

  // Direct HSIS Lookup for Owner/Staff
  const [hsisType, setHsisType] = useState<"id" | "name" | "phone" | "nik">("name");
  const [hsisKeyword, setHsisKeyword] = useState("");
  const [hsisLoading, setHsisLoading] = useState(false);
  const [hsisResults, setHsisResults] = useState<HsisCandidate[]>([]);
  const [hsisError, setHsisError] = useState<string | null>(null);

  // Reject + Save Candidates Modal/Inline State
  const [rejectTarget, setRejectTarget] = useState<HniVerificationItem | null>(null);
  const [rejectNotes, setRejectNotes] = useState("");
  const [candidates, setCandidates] = useState<HsisCandidate[]>([]);
  const [manualCandId, setManualCandId] = useState("");
  const [manualCandName, setManualCandName] = useState("");
  const [manualCandPhone, setManualCandPhone] = useState("");
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null);

  const loadVerifications = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiClient.get("/store/agents/verifications");
      setVerifications(Array.isArray(res.data?.data) ? res.data.data : []);
    } catch (err: any) {
      showToast.error("Error", err?.message || "Gagal memuat daftar verifikasi.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadVerifications();
  }, [loadVerifications]);

  const runHsisLookup = async (kw = hsisKeyword, type = hsisType) => {
    const clean = kw.trim();
    if (!clean) return;
    setHsisLoading(true);
    setHsisError(null);
    setHsisResults([]);
    try {
      const res = await apiClient.post("/store/agents/hsis-lookup", {
        keyword: clean,
        searchType: type,
      });
      const parsed = normalizeHsisRows(res.data?.data ?? res.data);
      setHsisResults(parsed);
      if (parsed.length === 0) {
        setHsisError(
          isEn
            ? `No member found in HSIS for "${clean}".`
            : `Data tidak ditemukan di HSIS untuk kata kunci "${clean}".`
        );
      }
    } catch (err: any) {
      setHsisError(
        err?.response?.data?.message ||
          err?.message ||
          (isEn ? "Failed to query HSIS (check HSIS session)." : "Gagal mengecek ke HSIS (pastikan session HSIS aktif).")
      );
    } finally {
      setHsisLoading(false);
    }
  };

  const handleApprove = async (item: HniVerificationItem) => {
    setActionLoadingId(item.id);
    try {
      await apiClient.post(`/store/agents/verifications/${item.id}/approve`, {
        hniMemberId: item.hniMemberId,
        hniMemberName: item.hniMemberName,
      });
      showToast.success(
        isEn ? "Approved" : "Verifikasi Disetujui",
        `${item.hniMemberId} (${item.hniMemberName})`
      );
      await loadVerifications();
      onChanged?.();
    } catch (err: any) {
      showToast.error("Error", err?.response?.data?.message || err?.message || "Gagal menyetujui.");
    } finally {
      setActionLoadingId(null);
    }
  };

  const handleOpenReject = (item: HniVerificationItem) => {
    setRejectTarget(item);
    setRejectNotes("");
    setCandidates([]);
    setHsisKeyword(item.hniMemberName || item.hniMemberId);
    setHsisType("name");
  };

  const handleAddCandidate = (cand: HsisCandidate) => {
    if (!cand.hniMemberId || !cand.hniMemberName) return;
    setCandidates((prev) => {
      if (prev.some((c) => c.hniMemberId === cand.hniMemberId)) return prev;
      const next = [...prev, cand];
      if (!rejectNotes.trim() && next.length >= 2) {
        const listStr = next.map((c) => `${c.hniMemberId} (${c.hniMemberName})`).join(" atau ");
        setRejectNotes(
          isEn
            ? `Found ${next.length} HNI IDs registered under your name in HSIS: ${listStr}. Please search and select one of these IDs in your Profile.`
            : `Ditemukan ${next.length} No. ID terdaftar di HSIS atas nama Anda: ${listStr}. Silakan pilih salah satu No. ID tersebut di menu Profil.`
        );
      }
      return next;
    });
  };

  const handleSubmitReject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    if (!rejectNotes.trim()) {
      showToast.error(
        isEn ? "Notes Required" : "Catatan Wajib Diisi",
        isEn ? "Provide clear guidance for the customer." : "Berikan catatan alasan penolakan / daftar ID untuk customer."
      );
      return;
    }
    setActionLoadingId(rejectTarget.id);
    try {
      await apiClient.post(`/store/agents/verifications/${rejectTarget.id}/reject`, {
        notes: rejectNotes.trim(),
        candidatesToRegister: candidates,
      });
      showToast.success(
        isEn ? "Rejected & Saved" : "Ditolak & ID Tersimpan",
        candidates.length > 0
          ? `${candidates.length} ID kandidat ikut disimpan ke DB lokal Tijarah.`
          : "Catatan penolakan berhasil dikirim ke customer."
      );
      setRejectTarget(null);
      setRejectNotes("");
      setCandidates([]);
      await loadVerifications();
      onChanged?.();
    } catch (err: any) {
      showToast.error("Error", err?.response?.data?.message || err?.message || "Gagal menolak pengajuan.");
    } finally {
      setActionLoadingId(null);
    }
  };

  const filtered = verifications.filter((v) =>
    statusFilter === "ALL" ? true : v.verificationStatus === statusFilter
  );

  const pendingCount = verifications.filter(
    (v) => v.verificationStatus === "PENDING_VERIFICATION"
  ).length;

  return (
    <div className="space-y-6">
      {/* 1. Pencarian Langsung ke Server HSIS (Owner/Staff Only) */}
      <TijarahCard tijarahVariant="default" className="p-5 border border-border-subtle bg-surface space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-primary-sage/10 text-primary-sage flex items-center justify-center shrink-0">
              <Globe className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-text-primary">
                {isEn ? "Direct HSIS Member Lookup (Staff/Owner)" : "Cek Member Langsung ke HSIS (Khusus Staf/Owner)"}
              </h3>
              <p className="text-[11px] text-text-muted">
                {isEn
                  ? "Search official HSIS records by ID, Name, Phone, or NIK before approving or rejecting customer requests."
                  : "Cari data resmi di HSIS berdasarkan No. ID, Nama, No. HP, atau NIK untuk memverifikasi pengajuan pelanggan."}
              </p>
            </div>
          </div>
          <TijarahButton
            type="button"
            size="sm"
            tijarahVariant="outline"
            isLoading={loading}
            onClick={loadVerifications}
            className="text-xs h-8 px-3 flex items-center gap-1.5 shrink-0 self-start sm:self-auto"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>{isEn ? "Refresh" : "Muat Ulang"}</span>
          </TijarahButton>
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            runHsisLookup();
          }}
          className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end"
        >
          <div className="sm:col-span-3">
            <label className="text-[11px] font-semibold text-text-muted block mb-1">
              {isEn ? "Search By" : "Cari Berdasarkan"}
            </label>
            <TijarahAsyncSelect
              value={hsisType}
              onChange={(val) => setHsisType(val as any)}
              options={[
                { id: "name", label: isEn ? "Member Name" : "Nama Member" },
                { id: "id", label: isEn ? "HNI ID" : "No. ID HNI" },
                { id: "phone", label: isEn ? "Phone Number" : "No. Handphone" },
                { id: "nik", label: "NIK (KTP)" },
              ]}
            />
          </div>
          <div className="sm:col-span-7">
            <TijarahInput
              label={isEn ? "HSIS Keyword" : "Kata Kunci HSIS"}
              placeholder={isEn ? "Enter HNI ID, full name, or phone..." : "Masukkan No. ID, nama lengkap, atau No. HP..."}
              value={hsisKeyword}
              onChange={(e) => setHsisKeyword(e.target.value)}
            />
          </div>
          <div className="sm:col-span-2">
            <TijarahButton
              type="submit"
              tijarahVariant="primary"
              isLoading={hsisLoading}
              className="w-full h-9 text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Search className="w-3.5 h-3.5" />
              <span>{isEn ? "Check HSIS" : "Cek HSIS"}</span>
            </TijarahButton>
          </div>
        </form>

        {hsisError && (
          <p className="text-xs font-semibold text-status-danger flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{hsisError}</span>
          </p>
        )}

        {hsisResults.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-border-subtle">
            <p className="text-[11px] font-bold text-text-muted">
              {isEn
                ? `Found ${hsisResults.length} result(s) from HSIS:`
                : `Ditemukan ${hsisResults.length} hasil dari HSIS:`}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
              {hsisResults.map((cand) => (
                <div
                  key={cand.hniMemberId}
                  className="p-3 rounded-xl border border-border-subtle bg-canvas flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-bold text-text-primary truncate">{cand.hniMemberName}</p>
                    <p className="font-mono text-[11px] text-primary-sage font-bold">
                      ID: {cand.hniMemberId} • {cand.tier}/{cand.rank}
                    </p>
                    {cand.phone && <p className="text-[10px] text-text-muted">HP: {cand.phone}</p>}
                  </div>
                  {rejectTarget && (
                    <TijarahButton
                      type="button"
                      size="sm"
                      tijarahVariant="outline"
                      onClick={() => handleAddCandidate(cand)}
                      className="text-[11px] h-7 px-2.5 shrink-0"
                    >
                      + {isEn ? "Add ID" : "Tambah ID"}
                    </TijarahButton>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </TijarahCard>

      {/* 2. Form Penolakan + Simpan Multiple ID ke DB Lokal */}
      {rejectTarget && (
        <TijarahCard tijarahVariant="default" className="p-5 border-2 border-status-danger/40 bg-status-danger/5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h4 className="text-sm font-bold text-status-danger">
                {isEn ? "Reject & Register Candidate IDs" : "Tolak Pengajuan & Simpan Kandidat ID ke DB"}
              </h4>
              <p className="text-xs text-text-muted">
                {rejectTarget.userFullName} ({rejectTarget.hniMemberId} — {rejectTarget.hniMemberName})
              </p>
            </div>
            <button
              type="button"
              onClick={() => setRejectTarget(null)}
              className="text-xs font-semibold text-text-muted hover:text-text-primary cursor-pointer"
            >
              {isEn ? "Close" : "Tutup"}
            </button>
          </div>

          <form onSubmit={handleSubmitReject} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-text-primary block">
                {isEn ? "Notes for Customer *" : "Catatan Penolakan / Pilihan ID untuk Pelanggan *"}
              </label>
              <textarea
                rows={3}
                value={rejectNotes}
                onChange={(e) => setRejectNotes(e.target.value)}
                placeholder={
                  isEn
                    ? "Example: 2 IDs found in HSIS under your name (0109xxxx & 0208xxxx). Please pick one in Profile."
                    : "Contoh: Ditemukan 2 No. ID terdaftar di HSIS atas nama Anda (0109xxxx & 0208xxxx). Silakan pilih salah satu di Profil."
                }
                className="w-full rounded-xl border border-border-subtle bg-surface p-3 text-xs text-text-primary"
                required
              />
            </div>

            <div className="p-3.5 rounded-xl border border-border-subtle bg-surface space-y-3">
              <p className="text-xs font-bold text-text-primary">
                {isEn
                  ? "Candidate HNI IDs to Save into Local DB (so customer won't need re-verification):"
                  : "Kandidat No. ID yang Disimpan ke DB Lokal (agar customer tidak perlu verifikasi 2 kali):"}
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-end">
                <div className="sm:col-span-3">
                  <TijarahInput
                    label="No. ID HNI"
                    placeholder="01093705"
                    value={manualCandId}
                    onChange={(e) => setManualCandId(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-4">
                  <TijarahInput
                    label={isEn ? "Name" : "Nama"}
                    placeholder="Nama Lengkap"
                    value={manualCandName}
                    onChange={(e) => setManualCandName(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-3">
                  <TijarahInput
                    label={isEn ? "Phone" : "No. HP"}
                    placeholder="0812..."
                    value={manualCandPhone}
                    onChange={(e) => setManualCandPhone(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <TijarahButton
                    type="button"
                    size="sm"
                    tijarahVariant="outline"
                    onClick={() => {
                      if (!manualCandId.trim() || !manualCandName.trim()) return;
                      handleAddCandidate({
                        hniMemberId: manualCandId.trim(),
                        hniMemberName: manualCandName.trim(),
                        phone: manualCandPhone.trim(),
                        rank: "A",
                        tier: "AB",
                      });
                      setManualCandId("");
                      setManualCandName("");
                      setManualCandPhone("");
                    }}
                    className="w-full h-9 text-xs font-bold flex items-center justify-center gap-1"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{isEn ? "Add" : "Tambah"}</span>
                  </TijarahButton>
                </div>
              </div>

              {candidates.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {candidates.map((c) => (
                    <span
                      key={c.hniMemberId}
                      className="inline-flex items-center gap-2 px-2.5 py-1 rounded-lg bg-primary-sage/10 border border-primary-sage/30 text-xs font-mono text-text-primary"
                    >
                      <span>
                        {c.hniMemberId} ({c.hniMemberName})
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCandidates((prev) => prev.filter((x) => x.hniMemberId !== c.hniMemberId))
                        }
                        className="text-status-danger cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex justify-end gap-2">
              <TijarahButton
                type="button"
                size="sm"
                tijarahVariant="ghost"
                onClick={() => setRejectTarget(null)}
              >
                {isEn ? "Cancel" : "Batal"}
              </TijarahButton>
              <TijarahButton
                type="submit"
                size="sm"
                tijarahVariant="danger"
                isLoading={actionLoadingId === rejectTarget.id}
                className="text-xs font-bold"
              >
                {isEn ? "Send Rejection & Save IDs" : "Tolak & Simpan Kandidat ID"}
              </TijarahButton>
            </div>
          </form>
        </TijarahCard>
      )}

      {/* 3. Daftar Pengajuan Verifikasi HNI */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: "ALL", label: isEn ? `All (${verifications.length})` : `Semua (${verifications.length})` },
            { id: "PENDING_VERIFICATION", label: isEn ? `Pending (${pendingCount})` : `Butuh Verifikasi (${pendingCount})` },
            { id: "REJECTED", label: isEn ? "Rejected" : "Ditolak" },
            { id: "VERIFIED", label: isEn ? "Verified" : "Terverifikasi" },
          ].map((f) => (
            <TijarahButton
              key={f.id}
              type="button"
              size="sm"
              tijarahVariant={statusFilter === f.id ? "primary" : "secondary"}
              onClick={() => setStatusFilter(f.id)}
              className="text-xs h-8 px-3 font-bold"
            >
              {f.label}
            </TijarahButton>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <TijarahCard tijarahVariant="default" className="p-8 text-center text-xs text-text-muted">
          {isEn ? "No HNI verification submissions found." : "Belum ada pengajuan verifikasi HNI."}
        </TijarahCard>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isPending = item.verificationStatus === "PENDING_VERIFICATION";
            const isRej = item.verificationStatus === "REJECTED";
            return (
              <TijarahCard
                key={item.id}
                tijarahVariant="default"
                className="p-4 border border-border-subtle bg-surface flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-bold text-text-primary">{item.userFullName}</span>
                    <span className="text-xs text-text-muted">({item.userEmail})</span>
                    <TijarahBadge
                      tijarahVariant={isPending ? "warning" : isRej ? "danger" : "success"}
                      className="text-[10px]"
                    >
                      {isPending ? (
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3" /> {isEn ? "Pending" : "Butuh Verifikasi"}
                        </span>
                      ) : isRej ? (
                        <span className="flex items-center gap-1">
                          <XCircle className="w-3 h-3" /> {isEn ? "Rejected" : "Ditolak"}
                        </span>
                      ) : (
                        <span className="flex items-center gap-1">
                          <CheckCircle2 className="w-3 h-3" /> {isEn ? "Verified" : "Terverifikasi"}
                        </span>
                      )}
                    </TijarahBadge>
                  </div>

                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                    <span>
                      {isEn ? "Submitted ID:" : "No. ID Diajukan:"}{" "}
                      <strong className="font-mono text-primary-sage">{item.hniMemberId}</strong>
                    </span>
                    <span>
                      {isEn ? "Name:" : "Nama:"} <strong>{item.hniMemberName}</strong>
                    </span>
                    <span>
                      {isEn ? "Phone:" : "No. HP:"}{" "}
                      <strong className="font-mono">{item.submittedPhone || item.userPhone || "-"}</strong>
                    </span>
                  </div>

                  {item.verificationNotes && (
                    <p className="text-[11px] text-text-muted italic">
                      {isEn ? "Notes:" : "Catatan:"} {item.verificationNotes}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <TijarahButton
                    type="button"
                    size="sm"
                    tijarahVariant="outline"
                    onClick={() => {
                      setHsisType("id");
                      setHsisKeyword(item.hniMemberId);
                      runHsisLookup(item.hniMemberId, "id");
                    }}
                    className="text-xs h-8 px-3 font-semibold flex items-center gap-1"
                  >
                    <Globe className="w-3.5 h-3.5 text-primary-sage" />
                    <span>{isEn ? "Check HSIS" : "Cek HSIS"}</span>
                  </TijarahButton>

                  {!item.isVerified && (
                    <>
                      <TijarahButton
                        type="button"
                        size="sm"
                        tijarahVariant="success"
                        isLoading={actionLoadingId === item.id}
                        onClick={() => handleApprove(item)}
                        className="text-xs h-8 px-3 font-bold flex items-center gap-1"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>{isEn ? "Approve" : "Setujui"}</span>
                      </TijarahButton>
                      <TijarahButton
                        type="button"
                        size="sm"
                        tijarahVariant="danger"
                        onClick={() => handleOpenReject(item)}
                        className="text-xs h-8 px-3 font-bold flex items-center gap-1"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        <span>{isEn ? "Reject & Note" : "Tolak & Catat"}</span>
                      </TijarahButton>
                    </>
                  )}
                </div>
              </TijarahCard>
            );
          })}
        </div>
      )}
    </div>
  );
}
