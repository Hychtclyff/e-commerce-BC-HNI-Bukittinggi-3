"use client";

import { useQuery } from "@tanstack/react-query";
import { profileApi } from "../api/profile.api";
import { UserVoucher } from "../types/profile.types";
import { useAuthStore } from "@/modules/auth/services/auth.store";

export function useVouchers() {
  const authUser = useAuthStore((state) => state.user);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const accessToken = useAuthStore((state) => state.accessToken);
  const hasHydrated = useAuthStore((state) => state._hasHydrated);
  const userId = authUser?.id;

  const {
    data: vouchersData,
    isLoading,
    isError,
    error,
    refetch,
  } = useQuery<UserVoucher[], Error>({
    queryKey: ["vouchers", userId],
    enabled: hasHydrated && Boolean(userId && isAuthenticated && accessToken),
    queryFn: async () => {
      return await profileApi.getVouchers(userId);
    },
    staleTime: 1000 * 60 * 5,
    retry: 1,
  });

  const vouchers = vouchersData || [];
  const activeVouchersCount = vouchers.filter((v) => !v.isUsed).length;

  return {
    vouchers,
    isLoading,
    isError,
    error: error?.message || null,
    activeVouchersCount,
    refreshVouchers: refetch,
  };
}

export default useVouchers;
