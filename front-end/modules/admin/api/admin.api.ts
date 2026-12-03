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

export interface MigrationStatusData {
  migrationFolders: string[];
  marker: { exists: boolean; updatedAt: string | null };
  tableStats: Array<{ table: string; count: number }>;
}

export interface MigrationRunResult {
  mode: string;
  success: boolean;
  exitCode?: number;
  durationMs: number;
  output: string;
}

export interface SystemErrorLogItem {
  id: string;
  level: "ERROR" | "WARN" | "FATAL";
  source: string;
  method?: string | null;
  path?: string | null;
  statusCode?: number | null;
  message: string;
  stack?: string | null;
  userId?: string | null;
  userEmail?: string | null;
  metadata?: Record<string, any> | null;
  resolved: boolean;
  resolvedAt?: string | null;
  createdAt: string;
}

export interface AdminSubscriptionItem {
  id: string;
  name: string;
  category: "HOSTING" | "DATABASE" | "PAYMENT_GATEWAY" | "SHIPPING" | "MESSAGING" | "LIBRARY_OTHER" | string;
  planName: string;
  billingCycle: "MONTHLY" | "YEARLY" | "PAY_PER_USE" | "FREE" | string;
  currency: "IDR" | "USD" | string;
  costAmount: number;
  status: "ACTIVE" | "FREE_TIER" | "TRIAL" | "EXPIRING_SOON" | "INACTIVE" | string;
  nextBillingDate?: string | null;
  billingUrl?: string | null;
  notes?: string | null;
}

export type AdminSubscriptionPayload = Omit<AdminSubscriptionItem, "id"> & { id?: string };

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

  async getMigrationStatus(): Promise<MigrationStatusData> {
    const res = await apiClient.get("/admin/migrations/status");
    return res.data?.data ?? res.data;
  },

  async runMigration(mode: "schema_guard" | "rbac_seed" | "db_sync"): Promise<MigrationRunResult> {
    const res = await apiClient.post("/admin/migrations/run", { mode }, { timeout: 120000 });
    return res.data?.data ?? res.data;
  },

  async clearCache(): Promise<{ clearedConfigKeys: number; timestamp: string }> {
    const res = await apiClient.post("/admin/cache/clear");
    this.invalidatePublicAssetsCache();
    return res.data?.data ?? res.data;
  },

  async getErrorLogs(params?: {
    status?: "all" | "open" | "resolved";
    search?: string;
    limit?: number;
  }): Promise<SystemErrorLogItem[]> {
    const res = await apiClient.get("/admin/error-logs", { params });
    return Array.isArray(res.data?.data) ? res.data.data : [];
  },

  async resolveErrorLog(id: string, resolved: boolean) {
    const res = await apiClient.patch(`/admin/error-logs/${id}/resolve`, { resolved });
    return res.data?.data ?? res.data;
  },

  async clearErrorLogs(all = false) {
    const res = await apiClient.delete("/admin/error-logs", {
      params: { all: all ? "true" : "false" },
    });
    return res.data?.data ?? res.data;
  },

  async getSubscriptions(): Promise<AdminSubscriptionItem[]> {
    const res = await apiClient.get("/admin/subscriptions");
    return Array.isArray(res.data?.data) ? res.data.data : [];
  },

  async saveSubscription(payload: AdminSubscriptionPayload): Promise<AdminSubscriptionItem> {
    const res = payload.id
      ? await apiClient.put(`/admin/subscriptions/${payload.id}`, payload)
      : await apiClient.post("/admin/subscriptions", payload);
    return res.data?.data ?? res.data;
  },

  async deleteSubscription(id: string): Promise<void> {
    await apiClient.delete(`/admin/subscriptions/${id}`);
  },
};
