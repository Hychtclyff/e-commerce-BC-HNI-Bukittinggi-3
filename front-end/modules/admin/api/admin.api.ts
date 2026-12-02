import apiClient from "@/lib/axios/client";

export interface SystemConfigItem {
  key: string;
  category: string;
  label: string;
  value: string;
  hasValue: boolean;
  isSecret: boolean;
  description?: string;
  updatedAt?: string;
}

export interface SystemAssetItem {
  id: string;
  assetKey: string;
  category: "BRAND" | "COURIER" | "BANK" | "LANDING";
  label: string;
  imageUrl: string;
  altText?: string;
  isActive: boolean;
  updatedAt?: string;
}

export interface ServerHealthStatus {
  status: "HEALTHY" | "DEGRADED";
  timestamp: string;
  uptimeSeconds: number;
  nodeEnv: string;
  database: { connected: boolean; latencyMs: number };
  memory: { rssMb: number; heapUsedMb: number; heapTotalMb: number };
  integrations: {
    biteshipConfigured: boolean;
    xenditConfigured: boolean;
    hsisConfigured: boolean;
    originPostalCode: string;
  };
}

export interface AdminUserItem {
  id: string;
  fullName: string;
  email: string;
  phoneNumber?: string | null;
  userType: string;
  position?: string | null;
  isActive: boolean;
  createdAt: string;
}

let cachedPublicAssets: SystemAssetItem[] | null = null;
let publicAssetsPromise: Promise<SystemAssetItem[]> | null = null;

export const adminApi = {
  async getPublicAssets(force = false): Promise<SystemAssetItem[]> {
    if (!force && cachedPublicAssets) return cachedPublicAssets;
    if (!force && publicAssetsPromise) return publicAssetsPromise;

    publicAssetsPromise = apiClient
      .get("/admin/public-assets", { skipAuthRedirect: true, skipGlobalToast: true } as any)
      .then((res) => {
        const rows = Array.isArray(res.data?.data) ? res.data.data : [];
        cachedPublicAssets = rows;
        return rows;
      })
      .catch(() => [])
      .finally(() => {
        publicAssetsPromise = null;
      });

    return publicAssetsPromise;
  },

  invalidatePublicAssetsCache() {
    cachedPublicAssets = null;
  },

  async getHealth(): Promise<ServerHealthStatus> {
    const res = await apiClient.get("/admin/health");
    return res.data?.data ?? res.data;
  },

  async getConfigs(): Promise<SystemConfigItem[]> {
    const res = await apiClient.get("/admin/configs");
    return Array.isArray(res.data?.data) ? res.data.data : [];
  },

  async updateConfigs(items: Array<{ key: string; value: string; category?: string; label?: string; isSecret?: boolean }>) {
    const res = await apiClient.put("/admin/configs", { items });
    return Array.isArray(res.data?.data) ? res.data.data : [];
  },

  async getAssets(): Promise<SystemAssetItem[]> {
    const res = await apiClient.get("/admin/assets");
    return Array.isArray(res.data?.data) ? res.data.data : [];
  },

  async upsertAsset(payload: {
    assetKey: string;
    category: "BRAND" | "COURIER" | "BANK" | "LANDING";
    label: string;
    imageUrl: string;
    altText?: string;
    isActive?: boolean;
  }): Promise<SystemAssetItem> {
    const res = await apiClient.post("/admin/assets", payload);
    this.invalidatePublicAssetsCache();
    return res.data?.data ?? res.data;
  },

  async deleteAsset(id: string) {
    const res = await apiClient.delete(`/admin/assets/${id}`);
    this.invalidatePublicAssetsCache();
    return res.data?.data ?? res.data;
  },

  async getUsers(): Promise<AdminUserItem[]> {
    const res = await apiClient.get("/admin/users");
    return Array.isArray(res.data?.data) ? res.data.data : [];
  },

  async updateUser(
    id: string,
    payload: { userType?: string; position?: string; isActive?: boolean }
  ): Promise<AdminUserItem> {
    const res = await apiClient.patch(`/admin/users/${id}`, payload);
    return res.data?.data ?? res.data;
  },
};
