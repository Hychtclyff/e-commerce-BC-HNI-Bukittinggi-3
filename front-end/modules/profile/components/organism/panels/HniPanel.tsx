"use client";

import React, { useState } from "react";
import { useTranslations } from "next-intl";
import { HniProfileData, SearchedHniMember } from "../../../types/profile.types";
import { HniAgentCard } from "../../molecules/HniAgentCard";
import { TijarahCard } from "@/components/atom/tijarahCard";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { TijarahInput } from "@/components/atom/tijarahInput";
import { SearchHniProfileSearch } from "../form/SearchHniProfileForm";
import {
  ShieldAlert,
  ShieldCheck,
  Pencil,
  ArrowLeft,
  Clock,
  CheckCircle2,
  Database,
  Globe,
  UserCheck,
} from "lucide-react";

interface HniPanelProps {
  hniProfile?: HniProfileData | null;
  onSubmitHni?: (data: any) => Promise<any>;
  onAddAddress?: (payload: any) => Promise<any>;
}

export function HniPanel({ hniProfile, onSubmitHni }: HniPanelProps) {
  const t = useTranslations("hniPanel");
  const tCommon = useTranslations("commonBtn");

  const isVerified = hniProfile?.isVerified ?? false;
  const hasPendingManual = Boolean(hniProfile?.hniMemberId && !isVerified);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [selectedMember, setSelectedMember] = useState<SearchedHniMember | null>(null);

  const [showManualFallback, setShowManualFallback] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [manualId, setManualId] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualError, setManualError] = useState<string | null>(null);

  const handleConfirmVerifiedMember = async () => {
    if (!selectedMember || !onSubmitHni) return;
    setIsSubmitting(true);
    try {
      await onSubmitHni({
        hniMemberId: selectedMember.hniMemberId,
        hniMemberName: selectedMember.hniMemberName,
        uplineName: selectedMember.uplineName || "",
        rank: selectedMember.rank || "",
        rankMarketing: selectedMember.rankMarketing || selectedMember.rank || "",
        isVerified: true,
      });
      setSelectedMember(null);
      setIsEditing(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmitManualPending = async (e: React.FormEvent) => {
    e.preventDefault();
    setManualError(null);
    const idClean = manualId.trim();
    const nameClean = manualName.trim();
    if (!idClean || idClean.length < 4) {
      setManualError("No. ID HNI wajib diisi minimal 4 karakter.");
      return;
    }
    if (!nameClean || nameClean.length < 3) {
      setManualError("Nama lengkap sesuai kartu HNI wajib diisi.");
      return;
    }
    if (!onSubmitHni) return;

    setIsSubmitting(true);
    try {
      await onSubmitHni({
        hniMemberId: idClean,
        hniMemberName: nameClean,
        uplineName: "",
        rank: "",
        rankMarketing: "",
        isVerified: false,
      });
      setShowManualFallback(false);
      setIsEditing(false);
      setManualId("");
      setManualName("");
    } catch (err: any) {
      setManualError(err?.message || "Gagal mengirim pengajuan verifikasi manual.");
    } finally {
      setIsSubmitting(false);
    }
  };

  if (isVerified && !isEditing) {
    return (
      <div className="flex flex-col gap-6 max-w-4xl">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-text-primary">{t("title")}</h3>
          <TijarahButton
            type="button"
            tijarahVariant="outline"
            onClick={() => setIsEditing(true)}
            className="text-xs py-2 px-3.5 flex items-center gap-1.5 font-bold"
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>{t("editHniBtn")}</span>
          </TijarahButton>
        </div>

        <HniAgentCard hni={hniProfile!} />

        <TijarahCard tijarahVariant="default" className="p-6 border border-border-subtle bg-primary-sage/5">
          <div className="flex items-center gap-3 mb-2">
            <ShieldCheck className="w-5 h-5 text-primary-sage" />
            <h4 className="font-bold text-base text-text-primary">{t("benefitTitle")}</h4>
          </div>
          <p className="text-xs text-text-muted leading-relaxed">{t("benefitDesc")}</p>
        </TijarahCard>
      </div>
    );
  }

  if (hasPendingManual && !isEditing) {
    return (
      <div className="flex flex-col gap-6 max-w-4xl">
        <TijarahCard tijarahVariant="default" className="p-6 border border-status-warning/40 bg-status-warning/5 space-y-4">
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-status-warning/15 text-status-warning flex items-center justify-center shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <span className="inline-block px-2 py-0.5 rounded-md bg-status-warning/15 text-status-warning text-[10px] font-bold uppercase tracking-wider mb-1">
                  Menunggu Konfirmasi Admin
                </span>
                <h3 className="text-base font-extrabold text-text-primary">
                  Verifikasi Kesesuaian ID Resmi &amp; Nama HNI
                </h3>
                <p className="text-xs text-text-muted mt-1 leading-relaxed">
                  Data manual Anda telah tercatat. Tim toko akan mengonfirmasi bahwa No. ID HNI resmi sesuai dengan nama terdaftar sebelum harga agen &amp; hak mitra diaktifkan.
                </p>
              </div>
            </div>

            <TijarahButton
              type="button"
              tijarahVariant="outline"
              size="sm"
              onClick={() => setIsEditing(true)}
              className="text-xs font-semibold"
            >
              Cari Ulang ID
            </TijarahButton>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border-subtle text-xs">
            <div className="p-3 rounded-xl bg-surface border border-border-subtle">
              <span className="text-[10px] uppercase font-bold text-text-muted block">No. ID HNI Diajukan</span>
              <span className="font-mono font-bold text-sm text-text-primary mt-0.5 block">
                {hniProfile?.hniMemberId}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-surface border border-border-subtle">
              <span className="text-[10px] uppercase font-bold text-text-muted block">Nama Terdaftar</span>
              <span className="font-bold text-sm text-text-primary mt-0.5 block">
                {hniProfile?.hniMemberName}
              </span>
            </div>
          </div>
        </TijarahCard>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      <TijarahCard tijarahVariant="default" className="p-6 sm:p-8 border border-border-subtle bg-surface space-y-6">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-border-subtle">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-primary-sage/10 text-primary-sage flex items-center justify-center shrink-0">
              <UserCheck className="w-5 h-5" />
            </div>
            <div>
              <span className="text-[11px] font-bold text-primary-sage uppercase tracking-wider">
                {isVerified ? t("membershipChangeBadge") : t("registrationBadge")}
              </span>
              <h3 className="text-lg sm:text-xl font-extrabold text-text-primary tracking-tight">
                {isVerified ? t("editHeaderTitle") : t("activateHeaderTitle")}
              </h3>
              <p className="text-xs text-text-muted mt-1 leading-relaxed">
                Cari No. ID HNI Anda langsung—sistem mengecek 2 tahap: database lokal Tijarah terlebih dahulu, lalu server live HSIS.
              </p>
            </div>
          </div>

          {(isVerified || hasPendingManual) && isEditing && (
            <TijarahButton
              type="button"
              tijarahVariant="ghost"
              onClick={() => setIsEditing(false)}
              className="text-xs py-1.5 px-3 flex items-center gap-1 text-text-muted"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{tCommon("cancel")}</span>
            </TijarahButton>
          )}
        </div>

        {/* Alur Pencarian 2 Tahap */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
          <div className="flex items-center gap-2.5 p-3 rounded-xl bg-canvas border border-border-subtle">
            <Database className="w-4 h-4 text-primary-sage shrink-0" />
            <div>
              <span className="font-bold text-text-primary block">Tahap 1: Database Lokal Tijarah</span>
              <span className="text-[11px] text-text-muted">Pencarian cepat ke cache mitra gerai</span>
            </div>
          </div>
          <div className="flex items-center gap-2.5 p-3 rounded-xl bg-canvas border border-border-subtle">
            <Globe className="w-4 h-4 text-primary-sage shrink-0" />
            <div>
              <span className="font-bold text-text-primary block">Tahap 2: Server Live HSIS</span>
              <span className="text-[11px] text-text-muted">Fallback otomatis jika belum ada di lokal</span>
            </div>
          </div>
        </div>

        {/* Pencarian Langsung */}
        <SearchHniProfileSearch
          selectedMemberId={selectedMember?.hniMemberId}
          onSelectMember={(member) => {
            setSelectedMember(member);
            if (member) {
              setShowManualFallback(false);
              setFallbackReason(null);
            }
          }}
          onSearchFailed={({ query, message }) => {
            setFallbackReason(message);
            setShowManualFallback(true);
            if (/^\d+$/.test(query)) {
              setManualId(query);
            } else if (query) {
              setManualName(query);
            }
          }}
        />

        {/* Preview Hasil Pencarian Resmi */}
        {selectedMember && (
          <div className="p-4 rounded-xl border border-primary-sage/30 bg-primary-sage/5 space-y-4">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              <div className="space-y-1">
                <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-status-success">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  Data Mitra Resmi Ditemukan
                </span>
                <h4 className="text-base font-extrabold text-text-primary">
                  {selectedMember.hniMemberName}
                </h4>
                <p className="text-xs text-text-muted font-mono">
                  ID HNI: {selectedMember.hniMemberId}
                  {selectedMember.rank ? ` • Pangkat: ${selectedMember.rank}` : ""}
                  {selectedMember.uplineName ? ` • Upline: ${selectedMember.uplineName}` : ""}
                </p>
              </div>
              <TijarahButton
                type="button"
                tijarahVariant="primary"
                isLoading={isSubmitting}
                onClick={handleConfirmVerifiedMember}
                className="text-xs font-bold px-4"
              >
                Aktifkan &amp; Tautkan ID HNI
              </TijarahButton>
            </div>
          </div>
        )}

        {/* Toggle / Fallback Input Manual (Hanya muncul saat search gagal / tidak ketemu / user klik) */}
        <div className="pt-2 border-t border-border-subtle">
          {!showManualFallback ? (
            <button
              type="button"
              onClick={() => setShowManualFallback(true)}
              className="text-xs font-semibold text-text-muted hover:text-primary-sage transition-colors cursor-pointer"
            >
              Tidak ditemukan atau server HSIS sedang bermasalah? Ajukan input manual →
            </button>
          ) : (
            <form
              onSubmit={handleSubmitManualPending}
              className="p-4 rounded-xl border border-status-warning/30 bg-status-warning/5 space-y-4"
            >
              <div className="flex items-start gap-2.5">
                <ShieldAlert className="w-4 h-4 text-status-warning shrink-0 mt-0.5" />
                <div className="text-xs">
                  <p className="font-bold text-text-primary">
                    Pengajuan Input Manual (Butuh Konfirmasi Admin)
                  </p>
                  <p className="text-text-muted mt-0.5 leading-relaxed">
                    {fallbackReason ? `${fallbackReason} ` : ""}
                    Masukkan cukup <strong>No. ID HNI</strong> dan <strong>Nama</strong> Anda. Status akun akan menunggu konfirmasi admin untuk memastikan kesesuaian ID resmi dengan nama.
                  </p>
                </div>
              </div>

              {manualError && (
                <p className="text-xs font-semibold text-status-danger">{manualError}</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <TijarahInput
                  label="No. ID HNI *"
                  placeholder="Contoh: 01093705"
                  value={manualId}
                  onChange={(e) => setManualId(e.target.value)}
                  required
                />
                <TijarahInput
                  label="Nama Lengkap Sesuai HNI *"
                  placeholder="Nama resmi pada kartu HNI"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  required
                />
              </div>

              <div className="flex items-center justify-end gap-2">
                <TijarahButton
                  type="button"
                  tijarahVariant="ghost"
                  size="sm"
                  onClick={() => setShowManualFallback(false)}
                  className="text-xs"
                >
                  Batal
                </TijarahButton>
                <TijarahButton
                  type="submit"
                  tijarahVariant="primary"
                  size="sm"
                  isLoading={isSubmitting}
                  className="text-xs font-bold"
                >
                  Ajukan Verifikasi Manual
                </TijarahButton>
              </div>
            </form>
          )}
        </div>
      </TijarahCard>
    </div>
  );
}

export default HniPanel;
