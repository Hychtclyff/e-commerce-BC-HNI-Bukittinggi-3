"use client";

import React, { useState } from "react";
import { useLocale } from "next-intl";
import { TijarahModal } from "@/components/atom/tijarahModal";
import { TijarahTabs, TijarahTabList, TijarahTab } from "@/components/atom/tijarahTabs";
import { TijarahTextArea } from "@/components/atom/tijarahTextArea";
import { TijarahInput } from "@/components/atom/tijarahInput";
import { TijarahButton } from "@/components/atom/tijarahButton";
import { storeApi } from "../../../api/store.api";
import { showToast } from "@/utils/toast";
import { ExternalLink, Globe, KeyRound, RefreshCw, ShieldCheck } from "lucide-react";

export interface IHsisConnectModalProps {
  isOpen: boolean;
  onClose: () => void;
  onConnected: () => void;
}

export const HsisConnectModal: React.FC<IHsisConnectModalProps> = ({
  isOpen,
  onClose,
  onConnected,
}) => {
  const locale = useLocale();
  const isEn = locale === "en";

  const [tab, setTab] = useState<"headless" | "interactive" | "manual">("headless");
  const [launchingBrowser, setLaunchingBrowser] = useState(false);
  const [headlessSessionId, setHeadlessSessionId] = useState("");
  const [captchaImage, setCaptchaImage] = useState("");
  const [loadingCaptcha, setLoadingCaptcha] = useState(false);
  const [submittingHeadless, setSubmittingHeadless] = useState(false);
  const [hsisUsername, setHsisUsername] = useState("");
  const [hsisPassword, setHsisPassword] = useState("");
  const [captchaCode, setCaptchaCode] = useState("");
  const [tokenInput, setTokenInput] = useState("");
  const [cookieInput, setCookieInput] = useState("");
  const [savingManual, setSavingManual] = useState(false);

  const handleLoadHeadlessCaptcha = async () => {
    setLoadingCaptcha(true);
    try {
      const data = await storeApi.startHsisHeadlessLogin();
      setHeadlessSessionId(data.sessionId);
      setCaptchaImage(data.captchaImageDataUrl);
      setCaptchaCode("");
    } catch (err: any) {
      showToast.error(
        isEn ? "Failed to Load CAPTCHA" : "Gagal Memuat CAPTCHA",
        err?.response?.data?.message || err?.message || "Gagal memuat CAPTCHA HSIS."
      );
    } finally {
      setLoadingCaptcha(false);
    }
  };

  const handleSubmitHeadlessLogin = async () => {
    if (!headlessSessionId) {
      await handleLoadHeadlessCaptcha();
      return;
    }
    if (!hsisUsername.trim() || !hsisPassword.trim() || !captchaCode.trim()) {
      showToast.error(
        isEn ? "Incomplete Form" : "Data Belum Lengkap",
        isEn
          ? "Username, Password, and CAPTCHA Code are required."
          : "Username, Password, dan Kode CAPTCHA wajib diisi."
      );
      return;
    }
    setSubmittingHeadless(true);
    try {
      const res = await storeApi.submitHsisHeadlessLogin({
        sessionId: headlessSessionId,
        username: hsisUsername.trim(),
        password: hsisPassword.trim(),
        captchaCode: captchaCode.trim(),
      });
      showToast.success(
        isEn ? "HSIS Connected" : "HSIS Terhubung",
        res.message || "Token HSIS berhasil ditangkap & disimpan."
      );
      setHeadlessSessionId("");
      setCaptchaImage("");
      setCaptchaCode("");
      setHsisPassword("");
      onConnected();
      onClose();
    } catch (err: any) {
      showToast.error(
        isEn ? "Login Failed" : "Login HSIS Gagal",
        err?.response?.data?.message || err?.message || "Periksa kembali Password/CAPTCHA lalu muat ulang."
      );
      setHeadlessSessionId("");
      setCaptchaImage("");
    } finally {
      setSubmittingHeadless(false);
    }
  };

  const handleLaunchInteractiveWindow = async () => {
    setLaunchingBrowser(true);
    try {
      const res = await storeApi.runHsisAutoLogin();
      if (res.success) {
        showToast.success(
          isEn ? "HSIS Connected" : "HSIS Terhubung",
          res.message ||
            (isEn
              ? "Bearer token captured and saved to database."
              : "Token Bearer HSIS berhasil ditangkap dan disimpan.")
        );
        onConnected();
        onClose();
      } else {
        showToast.error(
          isEn ? "Capture Failed" : "Gagal Menangkap Token",
          res.output ||
            (isEn
              ? "Please try again or use Manual Token."
              : "Silakan coba lagi atau gunakan tab Tempel Token Manual.")
        );
      }
    } catch (err: any) {
      showToast.error(isEn ? "Error" : "Gagal", err?.message || "Gagal membuka window login HSIS.");
    } finally {
      setLaunchingBrowser(false);
    }
  };

  const handleSaveManualToken = async () => {
    if (!tokenInput.trim()) {
      showToast.error(
        isEn ? "Token Required" : "Token Wajib Diisi",
        isEn ? "Paste your HSIS Bearer token first." : "Tempel Bearer Token HSIS terlebih dahulu."
      );
      return;
    }
    setSavingManual(true);
    try {
      const res = await storeApi.saveHsisToken(tokenInput.trim(), cookieInput.trim() || undefined);
      showToast.success(isEn ? "Token Saved" : "Token Disimpan", res.message);
      setTokenInput("");
      setCookieInput("");
      onConnected();
      onClose();
    } catch (err: any) {
      showToast.error(isEn ? "Failed" : "Gagal", err?.message || "Gagal menyimpan token HSIS.");
    } finally {
      setSavingManual(false);
    }
  };

  return (
    <TijarahModal
      isOpen={isOpen}
      onClose={onClose}
      title={isEn ? "Connect HSIS Session & Token" : "Hubungkan Sesi & Token HSIS"}
      description={
        isEn
          ? "Authenticate with HSIS HNI to enable real-time sales sync, balance check, and TP posting."
          : "Hubungkan akun HSIS HNI agar sinkronisasi penjualan, cek saldo, dan posting poin TP berjalan otomatis."
      }
      confirmText={
        tab === "headless"
          ? headlessSessionId
            ? isEn
              ? "Login & Save Token"
              : "Login & Simpan Token"
            : isEn
              ? "Load HSIS CAPTCHA"
              : "Muat CAPTCHA HSIS"
          : tab === "interactive"
            ? isEn
              ? "Open HSIS Login Window"
              : "Buka Window Login HSIS"
            : isEn
              ? "Save Token"
              : "Simpan & Aktifkan Token"
      }
      confirmVariant="primary"
      isConfirmLoading={
        tab === "headless"
          ? loadingCaptcha || submittingHeadless
          : tab === "interactive"
            ? launchingBrowser
            : savingManual
      }
      onConfirm={
        tab === "headless"
          ? handleSubmitHeadlessLogin
          : tab === "interactive"
            ? handleLaunchInteractiveWindow
            : handleSaveManualToken
      }
      showCancelButton
      cancelText={isEn ? "Cancel" : "Batal"}
      maxWidth="3xl"
    >
      <div className="space-y-4">
        <TijarahTabs
          variant="segmented"
          selectedKey={tab}
          onSelectionChange={(k) => setTab(k as "headless" | "interactive" | "manual")}
          className="w-full"
        >
          <TijarahTabList>
            <TijarahTab id="headless">
              <span className="flex items-center gap-1.5 text-xs font-bold">
                <Globe className="w-3.5 h-3.5" />
                {isEn ? "Web Login (VPS)" : "Login Web (VPS)"}
              </span>
            </TijarahTab>
            <TijarahTab id="interactive">
              <span className="flex items-center gap-1.5 text-xs font-bold">
                <ExternalLink className="w-3.5 h-3.5" />
                {isEn ? "Chrome Window (Local)" : "Window Chrome (Lokal)"}
              </span>
            </TijarahTab>
            <TijarahTab id="manual">
              <span className="flex items-center gap-1.5 text-xs font-bold">
                <KeyRound className="w-3.5 h-3.5" />
                {isEn ? "Manual Token" : "Tempel Token Manual"}
              </span>
            </TijarahTab>
          </TijarahTabList>
        </TijarahTabs>

        {tab === "headless" ? (
          <div className="space-y-3 text-xs">
            <div className="p-3 rounded-xl border border-primary-sage/30 bg-primary-sage/5 flex items-center justify-between gap-2">
              <span className="text-text-muted">
                {isEn
                  ? "Login directly via VPS Headless Chromium. Load the CAPTCHA image from HSIS below."
                  : "Login langsung melalui Headless Chromium di VPS. Klik muat CAPTCHA dari HSIS di bawah."}
              </span>
              <TijarahButton
                type="button"
                size="sm"
                tijarahVariant="outline"
                isLoading={loadingCaptcha}
                onClick={handleLoadHeadlessCaptcha}
                className="shrink-0 text-xs font-bold flex items-center gap-1"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{captchaImage ? "Muat Ulang" : "Muat CAPTCHA"}</span>
              </TijarahButton>
            </div>

            {captchaImage && (
              <div className="space-y-3 p-3.5 rounded-xl border border-border-subtle bg-canvas">
                <div className="space-y-2">
                  <div className="w-full flex justify-center rounded-xl border border-border-subtle bg-white p-2">
                    <img
                      src={captchaImage}
                      alt="CAPTCHA HSIS"
                      className="max-h-72 w-full object-contain"
                    />
                  </div>
                  <span className="block text-[11px] text-text-muted">
                    {isEn
                      ? "Type the security code shown in the image."
                      : "Ketik kode keamanan (CAPTCHA) yang tampil pada gambar."}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <TijarahInput
                    label={isEn ? "HSIS Username*" : "Username / ID HSIS*"}
                    placeholder="02862037"
                    value={hsisUsername}
                    onChange={(e) => setHsisUsername(e.target.value)}
                    className="text-xs"
                  />
                  <TijarahInput
                    type="password"
                    label={isEn ? "HSIS Password*" : "Password HSIS*"}
                    placeholder="••••••••"
                    value={hsisPassword}
                    onChange={(e) => setHsisPassword(e.target.value)}
                    className="text-xs"
                  />
                </div>
                <TijarahInput
                  label={isEn ? "Security Code (CAPTCHA)*" : "Kode Keamanan (CAPTCHA)*"}
                  placeholder="Masukkan kode dari gambar..."
                  value={captchaCode}
                  onChange={(e) => setCaptchaCode(e.target.value)}
                  className="text-xs font-mono"
                />
              </div>
            )}
          </div>
        ) : tab === "interactive" ? (
          <div className="p-4 rounded-xl border border-primary-sage/30 bg-primary-sage/5 space-y-2.5 text-xs">
            <div className="flex items-center gap-2 font-bold text-text-primary">
              <ShieldCheck className="w-4 h-4 text-primary-sage shrink-0" />
              <span>
                {isEn
                  ? "Interactive Chrome Window (Local PC)"
                  : "Alur Login Window Chrome Kecil (PC Lokal)"}
              </span>
            </div>
            <ol className="list-decimal list-inside space-y-1 text-text-muted leading-relaxed">
              <li>
                {isEn
                  ? "Click 'Open HSIS Login Window' below."
                  : "Klik tombol 'Buka Window Login HSIS' di bawah."}
              </li>
              <li>
                {isEn
                  ? "A small Chrome window will open https://hsis.hni.net/login/."
                  : "Window Chrome kecil akan terbuka langsung ke halaman https://hsis.hni.net/login/."}
              </li>
              <li>
                {isEn
                  ? "Enter your Username, Password, and Security Code manually."
                  : "Masukkan Username, Password, dan Security Code CAPTCHA secara manual lalu Submit."}
              </li>
              <li>
                {isEn
                  ? "Once logged in, Tijarah automatically captures the Bearer token and closes the window."
                  : "Setelah berhasil masuk ke dashboard HSIS, sistem otomatis menangkap Bearer Token dan menyimpannya ke database."}
              </li>
            </ol>
            {launchingBrowser && (
              <p className="text-[11px] font-semibold text-primary-sage pt-1">
                {isEn
                  ? "Waiting for login in Chrome window (up to 3 minutes)..."
                  : "Menunggu proses login Anda di window Chrome HSIS (maks. 3 menit)..."}
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <TijarahTextArea
              label={isEn ? "HSIS Bearer Token*" : "Bearer Token HSIS*"}
              placeholder={
                isEn
                  ? "Paste Bearer token from Postman or Browser DevTools..."
                  : "Tempel token Bearer HSIS dari Postman atau DevTools..."
              }
              value={tokenInput}
              onChange={(e) => setTokenInput(e.target.value)}
              className="text-xs font-mono min-h-[84px]"
            />
            <TijarahTextArea
              label={isEn ? "Session Cookie (Optional)" : "Cookie Sesi HSIS (Opsional)"}
              placeholder="PHPSESSID=..."
              value={cookieInput}
              onChange={(e) => setCookieInput(e.target.value)}
              className="text-xs font-mono min-h-[56px]"
            />
          </div>
        )}
      </div>
    </TijarahModal>
  );
};

export default HsisConnectModal;
