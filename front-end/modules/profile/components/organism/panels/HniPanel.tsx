"use client";

import React, { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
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
  UserCheck,
  XCircle,
} from "lucide-react";

interface HniPanelProps {
  hniProfile?: HniProfileData | null;
  onSubmitHni?: (data: any) => Promise<any>;
  onAddAddress?: (payload: any) => Promise<any>;
}

export function HniPanel({ hniProfile, onSubmitHni }: HniPanelProps) {
  const t = useTranslations("hniPanel");
  const tCommon = useTranslations("commonBtn");
  const locale = useLocale();
  const isEn = locale === "en";

  const isVerified = hniProfile?.isVerified ?? false;
  const verificationStatus = String(
    hniProfile?.verificationStatus || (isVerified ? "VERIFIED" : hniProfile?.hniMemberId ? "PENDING_VERIFICATION" : "")
  );
  const isRejected = verificationStatus === "REJECTED" && !isVerified;
  const hasPendingManual = Boolean(hniProfile?.hniMemberId && !isVerified);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [selectedMember, setSelectedMember] = useState<SearchedHniMember | null>(null);

  const [showManualFallback, setShowManualFallback] = useState(false);
  const [fallbackReason, setFallbackReason] = useState<string | null>(null);
  const [manualId, setManualId] = useState("");
  const [manualName, setManualName] = useState("");
  const [manualPhone, setManualPhone] = useState("");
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
    const phoneClean = manualPhone.trim();
    if (!idClean || idClean.length < 4) {
      setManualError(isEn ? "HNI ID must be at least 4 characters." : "No. ID HNI wajib diisi minimal 4 karakter.");
      return;
    }
    if (!nameClean || nameClean.length < 3) {
      setManualError(isEn ? "Full name matching your HNI card is required." : "Nama lengkap sesuai kartu HNI wajib diisi.");
      return;
    }
    if (!phoneClean || phoneClean.length < 8) {
      setManualError(isEn ? "Registered phone number is required (min. 8 digits)." : "No. Handphone terdaftar wajib diisi (minimal 8 digit).");
      return;
    }
    if (!onSubmitHni) return;

    setIsSubmitting(true);
    try {
      await onSubmitHni({
        hniMemberId: idClean,
        hniMemberName: nameClean,
        submittedPhone: phoneClean,
        uplineName: "",
        rank: "",
        rankMarketing: "",
        isVerified: false,
      });
      setShowManualFallback(false);
      setIsEditing(false);
      setManualId("");
      setManualName("");
      setManualPhone("");
    } catch (err: any) {
      setManualError(err?.message || (isEn ? "Failed to submit verification request." : "Gagal mengirim pengajuan verifikasi manual."));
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
        <TijarahCard
          tijarahVariant="default"
          className={`p-6 border space-y-4 ${
            isRejected
              ? "border-status-danger/40 bg-status-danger/5"
              : "border-status-warning/40 bg-status-warning/5"
          }`}
        >
          <div className="flex items-start justify-between gap-3 flex-wrap">
            <div className="flex items-start gap-3.5">
              <div
                className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${
                  isRejected
                    ? "bg-status-danger/15 text-status-danger"
                    : "bg-status-warning/15 text-status-warning"
                }`}
              >
                {isRejected ? <XCircle className="w-5 h-5" /> : <Clock className="w-5 h-5" />}
              </div>
              <div>
                <span
                  className={`inline-block px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider mb-1 ${
                    isRejected
                      ? "bg-status-danger/15 text-status-danger"
                      : "bg-status-warning/15 text-status-warning"
                  }`}
                >
                  {isRejected
                    ? isEn
                      ? "Verification Rejected — Action Required"
                      : "Pengajuan Ditolak — Perlu Penyesuaian"
                    : isEn
                      ? "Pending Admin Verification"
                      : "Butuh Verifikasi Admin"}
                </span>
                <h3 className="text-base font-extrabold text-text-primary">
                  {isRejected
                    ? isEn
                      ? "Please Review Admin Notes & Reselect Your HNI ID"
                      : "Periksa Catatan Admin & Pilih / Ajukan Ulang ID HNI"
                    : isEn
                      ? "Verifying Official HNI ID, Name & Phone"
                      : "Menunggu Verifikasi ID Resmi, Nama & No. HP HNI"}
                </h3>
                <p className="text-xs text-text-muted mt-1 leading-relaxed">
                  {isRejected
                    ? isEn
                      ? "Our team checked your submission against HSIS. Please read the notes below and search/select the matching ID."
                      : "Tim BC3 telah mengecek data Anda di HSIS. Baca catatan di bawah, lalu cari/pilih No. ID yang sesuai."
                    : isEn
                      ? "Your manual submission has been recorded. BC3 staff will verify your HNI ID against HSIS before activating Agent pricing."
                      : "Pengajuan Anda sudah tercatat. Tim BC3 akan memverifikasi kecocokan No. ID, Nama, dan No. HP Anda ke HSIS sebelum harga agen diaktifkan."}
                </p>
              </div>
            </div>

            <TijarahButton
              type="button"
              tijarahVariant={isRejected ? "primary" : "outline"}
              size="sm"
              onClick={() => setIsEditing(true)}
              className="text-xs font-semibold"
            >
              {isEn ? "Search / Update ID" : "Cari / Ubah ID"}
            </TijarahButton>
          </div>

          {isRejected && hniProfile?.verificationNotes && (
            <div className="p-3.5 rounded-xl border border-status-danger/30 bg-status-danger/10 text-xs text-text-primary space-y-1">
              <p className="font-bold text-status-danger">
                {isEn ? "Rejection / Candidate Notes from BC3 Admin:" : "Catatan Penolakan / Pilihan ID dari Admin BC3:"}
              </p>
              <p className="whitespace-pre-line leading-relaxed">{hniProfile.verificationNotes}</p>
            </div>
          )}

          {Array.isArray(hniProfile?.verificationCandidates) &&
            hniProfile.verificationCandidates.length > 0 && (
              <div className="p-4 rounded-xl border border-primary-sage/30 bg-surface space-y-3">
                <p className="text-xs font-bold text-text-primary">
                  {isEn
                    ? "Registered Candidate HNI IDs from BC3 Admin (Click to Activate Directly):"
                    : "Daftar No. ID HNI yang Didaftarkan Admin BC3 (Klik untuk Langsung Aktifkan):"}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {hniProfile.verificationCandidates.map((cand) => (
                    <div
                      key={cand.hniMemberId}
                      className="p-3 rounded-xl border border-border-subtle bg-canvas flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-bold text-text-primary truncate">{cand.hniMemberName}</p>
                        <p className="font-mono font-bold text-primary-sage text-[11px]">
                          ID: {cand.hniMemberId}
                          {cand.tier || cand.rank ? ` • ${[cand.tier, cand.rank].filter(Boolean).join("/")}` : ""}
                        </p>
                        {cand.phone && cand.phone !== "-" && (
                          <p className="text-[10px] text-text-muted font-mono">HP: {cand.phone}</p>
                        )}
                      </div>
                      <TijarahButton
                        type="button"
                        size="sm"
                        tijarahVariant="primary"
                        isLoading={isSubmitting}
                        onClick={async () => {
                          if (!onSubmitHni) return;
                          setIsSubmitting(true);
                          try {
                            await onSubmitHni({
                              hniMemberId: cand.hniMemberId,
                              hniMemberName: cand.hniMemberName,
                              submittedPhone: cand.phone || hniProfile?.submittedPhone || "",
                              rank: cand.rank || "A",
                              rankMarketing: cand.rank || "A",
                              uplineName: "",
                              isVerified: true,
                            });
                          } finally {
                            setIsSubmitting(false);
                          }
                        }}
                        className="text-[11px] h-8 px-3 font-bold shrink-0"
                      >
                        {isEn ? "Select & Activate" : "Pilih & Aktifkan"}
                      </TijarahButton>
                    </div>
                  ))}
                </div>
              </div>
            )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border-subtle text-xs">
            <div className="p-3 rounded-xl bg-surface border border-border-subtle">
              <span className="text-[10px] uppercase font-bold text-text-muted block">
                {isEn ? "Submitted HNI ID" : "No. ID HNI Diajukan"}
              </span>
              <span className="font-mono font-bold text-sm text-text-primary mt-0.5 block">
                {hniProfile?.hniMemberId}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-surface border border-border-subtle">
              <span className="text-[10px] uppercase font-bold text-text-muted block">
                {isEn ? "Registered Name" : "Nama Terdaftar"}
              </span>
              <span className="font-bold text-sm text-text-primary mt-0.5 block">
                {hniProfile?.hniMemberName}
              </span>
            </div>
            <div className="p-3 rounded-xl bg-surface border border-border-subtle">
              <span className="text-[10px] uppercase font-bold text-text-muted block">
                {isEn ? "Registered Phone" : "No. HP Terdaftar"}
              </span>
              <span className="font-mono font-bold text-sm text-text-primary mt-0.5 block">
                {hniProfile?.submittedPhone || "-"}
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
                {isEn
                  ? "Search your HNI Member ID in the BC3 Tijarah database. If not yet recorded, submit a manual verification request."
                  : "Cari No. ID HNI Anda di database BC Tijarah. Jika belum tercatat, ajukan verifikasi manual untuk dicek tim BC3."}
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

        {/* Info Sumber Database Lokal BC */}
        <div className="flex items-center gap-2.5 p-3 rounded-xl bg-canvas border border-border-subtle text-xs">
          <Database className="w-4 h-4 text-primary-sage shrink-0" />
          <div>
            <span className="font-bold text-text-primary block">
              {isEn ? "BC3 Tijarah Member Database" : "Database Mitra Lokal BC Tijarah"}
            </span>
            <span className="text-[11px] text-text-muted">
              {isEn
                ? "Includes members who have transacted with BC3 or been verified by our staff."
                : "Mencakup mitra langganan BC yang pernah bertransaksi atau telah diverifikasi admin."}
            </span>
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
              {isEn
                ? "ID not found in BC3 database? Submit manual verification →"
                : "Belum terdaftar di database BC3? Ajukan verifikasi manual →"}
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
                    {isEn
                      ? "Manual Verification Request (Admin Review)"
                      : "Pengajuan Verifikasi Manual (Butuh Verifikasi Admin)"}
                  </p>
                  <p className="text-text-muted mt-0.5 leading-relaxed">
                    {fallbackReason ? `${fallbackReason} ` : ""}
                    {isEn
                      ? "Enter your HNI ID, Full Name, and Registered Phone Number. Our staff will verify it directly in HSIS."
                      : "Masukkan No. ID HNI, Nama Lengkap, dan No. Handphone terdaftar. Tim BC3 akan mengecek langsung ke HSIS."}
                  </p>
                </div>
              </div>

              {manualError && (
                <p className="text-xs font-semibold text-status-danger">{manualError}</p>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <TijarahInput
                  label={isEn ? "HNI ID *" : "No. ID HNI *"}
                  placeholder="Contoh: 01093705"
                  value={manualId}
                  onChange={(e) => setManualId(e.target.value)}
                  required
                />
                <TijarahInput
                  label={isEn ? "Full Name (HNI Card) *" : "Nama Lengkap Sesuai HNI *"}
                  placeholder={isEn ? "Official name on HNI card" : "Nama resmi pada kartu HNI"}
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  required
                />
                <TijarahInput
                  label={isEn ? "Registered Phone Number *" : "No. HP Terdaftar *"}
                  placeholder="0812xxxxxxxx"
                  value={manualPhone}
                  onChange={(e) => setManualPhone(e.target.value)}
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
