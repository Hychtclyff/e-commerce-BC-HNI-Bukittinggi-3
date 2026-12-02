"use client";

import React from "react";
import { AdminPanelView } from "@/modules/admin/components/AdminPanelView";
import { useAuthStore } from "@/modules/auth/services/auth.store";
import { hasAdminAccess } from "@/lib/auth/erpAccess";
import { GlobalError401State } from "@/components/molecules/states";

export default function AdminPage() {
  const user = useAuthStore((s) => s.user);
  const hasHydrated = useAuthStore((s) => s._hasHydrated);

  if (!hasHydrated) return null;
  if (!user || !hasAdminAccess(user)) {
    return <GlobalError401State />;
  }

  return <AdminPanelView />;
}
