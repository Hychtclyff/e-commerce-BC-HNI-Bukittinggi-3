import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";

export interface User {
    id: string;
    email: string;
    fullName?: string;
    phone?: string;
    role?: string;
    [key: string]: any;
}

interface AuthState {
    user: User | null;
    accessToken: string | null;
    refreshToken: string | null;
    isAuthenticated: boolean;
    _hasHydrated: boolean;

    // Actions
    setAuth: (payload: { user: User; accessToken: string; refreshToken?: string }) => void;
    setTokens: (tokens: { accessToken: string; refreshToken?: string }) => void;
    setUser: (user: User | null) => void;
    setHasHydrated: (hydrated: boolean) => void;
    logout: () => void;
}

export const useAuthStore = create<AuthState>()(
    persist(
        (set) => ({
            user: null,
            accessToken: null,
            refreshToken: null,
            isAuthenticated: false,
            _hasHydrated: false,

            setAuth: ({ user, accessToken, refreshToken = null }) =>
                set({
                    user,
                    accessToken,
                    refreshToken,
                    isAuthenticated: true,
                }),

            setTokens: ({ accessToken, refreshToken = null }) =>
                set((state) => ({
                    accessToken,
                    refreshToken: refreshToken ?? state.refreshToken,
                    isAuthenticated: !!accessToken,
                })),

            setUser: (user) =>
                set({
                    user,
                    isAuthenticated: !!user,
                }),

            setHasHydrated: (hydrated) =>
                set({
                    _hasHydrated: hydrated,
                }),

            logout: () =>
                set({
                    user: null,
                    accessToken: null,
                    refreshToken: null,
                    isAuthenticated: false,
                }),
        }),
        {
            name: "tijarah-auth-storage",
            storage: createJSONStorage(() => localStorage),
            partialize: (state) => ({
                user: state.user,
                accessToken: state.accessToken,
                isAuthenticated: state.isAuthenticated,
            }),
            onRehydrateStorage: () => (state) => {
                state?.setHasHydrated(true);
            },
        }
    )
);

/**
 * Waits until Zustand persist has finished rehydrating auth state from localStorage
 * (bounded by a short timeout so SSR/broken storage never hangs requests).
 */
export function waitForAuthHydration(timeoutMs = 300): Promise<void> {
    if (typeof window === "undefined") return Promise.resolve();
    const store = useAuthStore as any;
    if (useAuthStore.getState()._hasHydrated || store.persist?.hasHydrated?.()) {
        return Promise.resolve();
    }
    return new Promise((resolve) => {
        const timer = setTimeout(resolve, timeoutMs);
        const unsub = store.persist?.onFinishHydration?.(() => {
            clearTimeout(timer);
            unsub?.();
            resolve();
        });
        if (!unsub) {
            clearTimeout(timer);
            resolve();
        }
    });
}
