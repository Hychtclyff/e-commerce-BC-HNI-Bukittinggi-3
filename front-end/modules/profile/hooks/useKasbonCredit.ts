"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { profileApi } from "../api/profile.api";
import { B2BCreditProfileData, CreditLedgerEntry, CreditApplicationPayload } from "../types/profile.types";
import { useAuthStore } from "@/modules/auth/services/auth.store";

export function useKasbonCredit(initialAccount?: B2BCreditProfileData | null) {
  const queryClient = useQueryClient();
  const authUser = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state._hasHydrated);
  const userId = authUser?.id;
  const authReady = hasHydrated && Boolean(userId && isAuthenticated && accessToken);

  // ── 1. Fetch Akun Kasbon B2B ──────────────────────────────────────────────
  const {
    data: creditAccountData,
    isLoading: isAccountLoading,
    isError: isAccountError,
    error: accountError,
    refetch: refetchAccount,
  } = useQuery<B2BCreditProfileData, Error>({
    queryKey: ["credit-account", userId],
    enabled: authReady,
    queryFn: async () => {
      try {
        return await profileApi.getCreditAccount(userId);
      } catch (err: any) {
        if (initialAccount) return initialAccount;
        throw err;
      }
    },
    staleTime: 1000 * 60 * 3, // 3 menit
    retry: 1,
  });

  // ── 2. Mutation Pengajuan Plafon Kasbon B2B ───────────────────────────────
  const applyCreditMutation = useMutation<B2BCreditProfileData, Error, CreditApplicationPayload>({
    mutationFn: async (payload: CreditApplicationPayload) => {
      return await profileApi.applyCreditAccount(payload);
    },
    onSuccess: (newAccount) => {
      queryClient.setQueryData(["credit-account", userId], newAccount);
      queryClient.invalidateQueries({ queryKey: ["profile", userId] });
    },
  });

  // ── 2. Fetch Riwayat Mutasi Kasbon (Ledger) ───────────────────────────────
  const {
    data: ledgerEntriesData,
    isLoading: isLedgerLoading,
    isError: isLedgerError,
    error: ledgerError,
    refetch: refetchLedger,
  } = useQuery<CreditLedgerEntry[], Error>({
    queryKey: ["credit-ledger", userId],
    enabled: authReady,
    queryFn: async () => {
      return await profileApi.getCreditLedger(userId);
    },
    staleTime: 1000 * 60 * 3,
    retry: 1,
  });

  const creditAccount = creditAccountData || initialAccount || null;
  const ledgerEntries = ledgerEntriesData || [];

  // Hitung sisa hari jatuh tempo H+14
  const getDaysUntilDue = (): number | null => {
    if (!creditAccount?.dueDate) return null;
    const due = new Date(creditAccount.dueDate).getTime();
    const now = new Date().getTime();
    return Math.ceil((due - now) / (1000 * 3600 * 24));
  };

  const refetchAll = async () => {
    await Promise.all([refetchAccount(), refetchLedger()]);
  };

  return {
    creditAccount,
    ledgerEntries,
    isLoading: isAccountLoading || isLedgerLoading,
    isError: isAccountError || isLedgerError,
    error: accountError?.message || ledgerError?.message || null,
    daysUntilDue: getDaysUntilDue(),
    refreshKasbon: refetchAll,
    applyCredit: applyCreditMutation.mutateAsync,
    isApplying: applyCreditMutation.isPending,
    applyError: applyCreditMutation.error?.message || null,
  };
}

export default useKasbonCredit;
