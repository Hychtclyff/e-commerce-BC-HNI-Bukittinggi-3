"use client";

import { useState, useEffect, useTransition, useCallback } from "react";
import { authService } from "@/modules/auth/services/auth.service";
import clsx from "clsx";
import { TijarahButton } from "@/components/atom/tijarahButton";

/**
 * Variasi styling kustom untuk tombol Kirim Ulang Verifikasi / OTP
 */
export const RESEND_BTN_VARIANTS = {
    link: "text-sm font-semibold text-primary-sage hover:text-primary-dark hover:underline transition-colors p-0 bg-transparent shadow-none border-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed min-w-0 h-auto",
    button: "w-full rounded-xl border border-border-subtle bg-canvas px-4 py-2.5 text-sm font-semibold text-text-primary transition-all hover:bg-surface hover:shadow-sm disabled:opacity-50 disabled:cursor-not-allowed",
    ghost: "px-3 py-1.5 rounded-lg text-sm font-semibold text-primary-sage hover:bg-primary-sage/10 transition-colors disabled:opacity-50 disabled:cursor-not-allowed",
    outline: "w-full rounded-xl border border-primary-sage px-4 py-2 text-sm font-semibold text-primary-sage hover:bg-primary-sage hover:text-white transition-all disabled:opacity-50 disabled:cursor-not-allowed",
} as const;

export type ResendBtnVariant = keyof typeof RESEND_BTN_VARIANTS;

export interface ResendVerificationButtonProps {
    email?: string;
    label?: string;
    loadingLabel?: string;
    type?: "signup" | "email_change";
    initialCooldown?: number;
    variant?: ResendBtnVariant;
    className?: string;
    onResent?: (otpExpiresInSeconds: number) => void;
}

function getResendStorageKey(email: string, type: string) {
    return `tijarah_otp_resend_until:${type}:${email.trim().toLowerCase()}`;
}

export function ResendVerificationButton({
    email = "",
    label = "Kirim Ulang Kode",
    loadingLabel = "Mengirim...",
    type = "signup",
    initialCooldown = 60,
    variant = "link",
    className = "",
    onResent,
}: ResendVerificationButtonProps) {
    const [isPending, startTransition] = useTransition();
    const [cooldown, setCooldown] = useState(0);
    const [errorText, setErrorText] = useState<string | null>(null);
    const [successText, setSuccessText] = useState<string | null>(null);

    const persistCooldown = useCallback(
        (seconds: number) => {
            if (typeof window === "undefined" || !email) return;
            const target = Date.now() + seconds * 1000;
            try {
                localStorage.setItem(getResendStorageKey(email, type), String(target));
            } catch {
                // ignore storage error
            }
            setCooldown(seconds);
        },
        [email, type]
    );

    // Sync cooldown dari localStorage saat mount / email berubah agar tidak reset saat reload
    useEffect(() => {
        if (typeof window === "undefined" || !email) {
            setCooldown(0);
            return;
        }
        const key = getResendStorageKey(email, type);
        try {
            const raw = localStorage.getItem(key);
            if (raw) {
                const remaining = Math.ceil((Number(raw) - Date.now()) / 1000);
                setCooldown(remaining > 0 ? remaining : 0);
            } else if (initialCooldown > 0) {
                const target = Date.now() + initialCooldown * 1000;
                localStorage.setItem(key, String(target));
                setCooldown(initialCooldown);
            }
        } catch {
            setCooldown(initialCooldown);
        }
    }, [email, type, initialCooldown]);

    // Tick berbasis timestamp agar tetap akurat meski tab background / sleep
    useEffect(() => {
        if (cooldown <= 0 || typeof window === "undefined" || !email) return;

        const key = getResendStorageKey(email, type);
        const timer = setInterval(() => {
            try {
                const raw = localStorage.getItem(key);
                if (!raw) {
                    setCooldown(0);
                    return;
                }
                const remaining = Math.ceil((Number(raw) - Date.now()) / 1000);
                if (remaining <= 0) {
                    setCooldown(0);
                    clearInterval(timer);
                } else {
                    setCooldown(remaining);
                }
            } catch {
                setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
            }
        }, 1000);

        return () => clearInterval(timer);
    }, [cooldown, email, type]);

    const handleResend = () => {
        if (cooldown > 0 || !email) return;
        setErrorText(null);
        setSuccessText(null);

        startTransition(async () => {
            try {
                const res = await authService.resendOtp(email, type);
                if (res?.error) {
                    setErrorText(res.error);
                } else {
                    const payload = res?.data ?? res;
                    const cd = Number(
                        payload?.cooldownSeconds ||
                        payload?.cooldown ||
                        res?.cooldownSeconds ||
                        60
                    );
                    const expiresIn = Number(payload?.otpExpiresInSeconds || 300);
                    setSuccessText(res?.message || "Kode OTP baru telah dikirim ke email Anda.");
                    persistCooldown(cd);
                    onResent?.(expiresIn);
                }
            } catch (err: any) {
                console.error("Gagal mengirim ulang OTP:", err);
                const msg =
                    err?.response?.data?.message ||
                    err?.data?.message ||
                    err?.message ||
                    "Gagal mengirim ulang kode OTP.";

                setErrorText(msg);

                const cd = Number(
                    err?.response?.data?.data?.cooldownSeconds ||
                    err?.response?.data?.cooldownSeconds ||
                    err?.data?.cooldownSeconds ||
                    60
                );

                if (
                    msg.includes("60 seconds") ||
                    msg.includes("60 detik") ||
                    msg.includes("rate limit") ||
                    msg.includes("security purposes") ||
                    err?.status === 429 ||
                    err?.response?.status === 429
                ) {
                    persistCooldown(cd);
                }
            }
        });
    };

    const isDisabled = isPending || cooldown > 0 || !email;
    const variantStyle = RESEND_BTN_VARIANTS[variant] || RESEND_BTN_VARIANTS.link;

    return (
        <div className="flex flex-col items-center gap-1.5 w-full">
            <TijarahButton
                id="resend-verification-btn"
                type="button"
                tijarahVariant="ghost"
                size="sm"
                onPress={handleResend}
                isDisabled={isDisabled}
                isLoading={isPending}
                className={clsx(variantStyle, className)}
            >
                {isPending ? (
                    <span>{loadingLabel}</span>
                ) : cooldown > 0 ? (
                    <span className="text-text-muted">
                        {label} ({cooldown}s)
                    </span>
                ) : (
                    <span>{label}</span>
                )}
            </TijarahButton>

            {errorText && (
                <p className="text-xs text-status-danger text-center animate-fadeIn font-medium">
                    {errorText}
                </p>
            )}

            {successText && (
                <p className="text-xs text-status-success text-center animate-fadeIn font-medium">
                    {successText}
                </p>
            )}
        </div>
    );
}
