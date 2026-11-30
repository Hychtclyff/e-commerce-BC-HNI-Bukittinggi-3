"use client";

import React, { useState } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Search, Zap, RefreshCw, Loader2, ShieldAlert } from "lucide-react";
import { authService } from "@/modules/auth/services/auth.service";
import { useAuthStore } from "@/modules/auth/services/auth.store";
import { getPostLoginRedirectPath } from "@/lib/auth/erpAccess";

export function DevQuickLogin() {
    if (process.env.NODE_ENV !== "development") {
        return null;
    }

    return <DevQuickLoginPanel />;
}

function DevQuickLoginPanel() {
    const router = useRouter();
    const [isOpen, setIsOpen] = useState(false);
    const [search, setSearch] = useState("");
    const [activeUserId, setActiveUserId] = useState<string | null>(null);
    const [errorMsg, setErrorMsg] = useState<string | null>(null);

    const {
        data: users = [],
        isLoading,
        isFetching,
        refetch,
        error: fetchError,
    } = useQuery({
        queryKey: ["dev-auth-users", search],
        queryFn: () => authService.devListUsers(search),
        enabled: isOpen,
        retry: false,
    });

    const { mutate: quickLogin, isPending } = useMutation({
        mutationFn: (userId: string) => {
            setActiveUserId(userId);
            setErrorMsg(null);
            return authService.devLogin(userId);
        },
        onSuccess: (resData: any) => {
            const loggedUser =
                resData?.data?.user || resData?.user || useAuthStore.getState().user;
            const nextUrl =
                typeof window !== "undefined"
                    ? new URLSearchParams(window.location.search).get("next")
                    : null;
            router.push(getPostLoginRedirectPath(loggedUser, nextUrl));
        },
        onError: (err: any) => {
            const msg =
                err?.data?.message ||
                err?.response?.data?.message ||
                err?.message ||
                "Gagal melakukan dev quick-login.";
            setErrorMsg(msg);
            setActiveUserId(null);
        },
    });

    return (
        <div className="rounded-2xl border border-dashed border-accent-gold/50 bg-accent-gold/5 p-3.5 text-left">
            <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-accent-gold/15 text-accent-gold text-[10px] font-bold uppercase tracking-wider">
                        <Zap className="w-3 h-3" />
                        DEV ONLY
                    </span>
                    <span className="text-xs font-semibold text-text-primary truncate">
                        Quick Login (Tanpa Password)
                    </span>
                </div>
                <button
                    type="button"
                    onClick={() => setIsOpen((v) => !v)}
                    className="text-xs font-semibold text-primary-sage hover:underline shrink-0 cursor-pointer"
                >
                    {isOpen ? "Tutup" : "Pilih User"}
                </button>
            </div>

            {isOpen && (
                <div className="mt-3 space-y-2.5">
                    <div className="flex items-center gap-1.5">
                        <div className="relative flex-1">
                            <Search className="w-3.5 h-3.5 text-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                            <input
                                type="text"
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                placeholder="Cari nama, email, atau HP..."
                                className="w-full pl-8 pr-2.5 py-1.5 text-xs rounded-lg border border-border-subtle bg-surface text-text-primary placeholder:text-text-muted focus:outline-none focus:ring-1 focus:ring-primary-sage"
                            />
                        </div>
                        <button
                            type="button"
                            onClick={() => refetch()}
                            disabled={isFetching}
                            title="Refresh daftar user"
                            className="p-1.5 rounded-lg border border-border-subtle bg-surface hover:bg-surface-hover text-text-muted hover:text-text-primary transition-colors cursor-pointer disabled:opacity-50"
                        >
                            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? "animate-spin" : ""}`} />
                        </button>
                    </div>

                    {(errorMsg || fetchError) && (
                        <div className="flex items-start gap-1.5 text-[11px] text-red-600 bg-red-500/10 border border-red-500/20 rounded-lg px-2.5 py-1.5">
                            <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                            <span>
                                {errorMsg ||
                                    (fetchError as any)?.data?.message ||
                                    (fetchError as any)?.message ||
                                    "Gagal memuat daftar user."}
                            </span>
                        </div>
                    )}

                    <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
                        {isLoading ? (
                            <div className="flex items-center justify-center py-6 text-xs text-text-muted gap-2">
                                <Loader2 className="w-4 h-4 animate-spin" />
                                <span>Memuat user dari database...</span>
                            </div>
                        ) : users.length === 0 ? (
                            <div className="text-center py-5 text-xs text-text-muted">
                                Tidak ada user ditemukan.
                            </div>
                        ) : (
                            users.map((user) => {
                                const isLoggingThis = isPending && activeUserId === user.id;
                                const roleLabel = user.staffRole || user.userType || "USER";
                                const isStaff = Boolean(user.staffRole);

                                return (
                                    <button
                                        key={user.id}
                                        type="button"
                                        disabled={isPending || user.isActive === false}
                                        onClick={() => quickLogin(user.id)}
                                        className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-border-subtle bg-surface hover:border-primary-sage/50 hover:bg-primary-sage/5 transition-all text-left cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                                    >
                                        <div className="min-w-0 flex-1">
                                            <div className="flex items-center gap-1.5">
                                                <span className="text-xs font-semibold text-text-primary truncate">
                                                    {user.fullName || "(Tanpa Nama)"}
                                                </span>
                                                <span
                                                    className={`px-1.5 py-0.5 rounded text-[9px] font-bold uppercase shrink-0 ${
                                                        isStaff
                                                            ? "bg-primary-sage/15 text-primary-sage"
                                                            : "bg-border-subtle/60 text-text-muted"
                                                    }`}
                                                >
                                                    {roleLabel}
                                                </span>
                                            </div>
                                            <p className="text-[11px] text-text-muted truncate">
                                                {user.email}
                                                {user.phoneNumber ? ` • ${user.phoneNumber}` : ""}
                                            </p>
                                        </div>

                                        <span className="text-[11px] font-semibold text-primary-sage shrink-0">
                                            {isLoggingThis ? (
                                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                            ) : (
                                                "Masuk →"
                                            )}
                                        </span>
                                    </button>
                                );
                            })
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}

export default DevQuickLogin;
