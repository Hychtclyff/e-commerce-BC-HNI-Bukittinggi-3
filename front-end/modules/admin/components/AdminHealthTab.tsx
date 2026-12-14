"use client";

import React from "react";
import { Activity, AlertTriangle, CheckCircle2, Database, KeyRound, Mail, Server } from "lucide-react";
import type { ServerHealthStatus } from "../api/admin.api";

interface AdminHealthTabProps {
  isEn: boolean;
  health: ServerHealthStatus;
}

export const AdminHealthTab: React.FC<AdminHealthTabProps> = ({ isEn, health }) => {
  const formatUptime = (sec: number) => {
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s = sec % 60;
    return `${h}j ${m}m ${s}d`;
  };

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      <div className="p-5 rounded-2xl border border-border-subtle bg-surface space-y-2">
        <div className="flex items-center gap-2 text-xs font-bold text-text-muted uppercase">
          <Server className="w-4 h-4 text-primary-sage" />
          <span>Runtime Server</span>
        </div>
        <div className="flex items-center gap-2">
          {health.status === "HEALTHY" ? (
            <CheckCircle2 className="w-5 h-5 text-status-success" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-status-warning" />
          )}
          <span className="text-lg font-black">{health.status}</span>
        </div>
        <p className="text-xs text-text-muted">
          Env: <strong>{health.nodeEnv}</strong> • Uptime: <strong>{formatUptime(health.uptimeSeconds)}</strong>
        </p>
        <p className="text-xs text-text-muted">
          Heap: {health.memory.heapUsedMb}MB / {health.memory.heapTotalMb}MB (RSS {health.memory.rssMb}MB)
        </p>
      </div>

      <div className="p-5 rounded-2xl border border-border-subtle bg-surface space-y-2">
        <div className="flex items-center gap-2 text-xs font-bold text-text-muted uppercase">
          <Database className="w-4 h-4 text-primary-sage" />
          <span>Database PostgreSQL</span>
        </div>
        <p className={`text-lg font-black ${health.database.connected ? "text-status-success" : "text-status-danger"}`}>
          {health.database.connected ? "TERHUBUNG" : "TERPUTUS"}
        </p>
        <p className="text-xs text-text-muted">
          Latency Query: <strong className="font-mono">{health.database.latencyMs} ms</strong>
        </p>
        <p className="text-xs text-text-muted">
          Error Terbuka: <strong className="font-mono">{health.openErrorsCount ?? 0}</strong>
        </p>
      </div>

      <div className="p-5 rounded-2xl border border-border-subtle bg-surface space-y-2">
        <div className="flex items-center gap-2 text-xs font-bold text-text-muted uppercase">
          <Activity className="w-4 h-4 text-primary-sage" />
          <span>Outbox &amp; Cron Workers</span>
        </div>
        <div className="space-y-1 text-xs">
          <p className="flex justify-between">
            <span>Outbox Pending:</span>
            <strong className="font-mono">{health.outbox?.pending ?? 0}</strong>
          </p>
          <p className="flex justify-between">
            <span>Outbox Failed:</span>
            <strong className={`font-mono ${(health.outbox?.failed ?? 0) > 0 ? "text-status-danger" : ""}`}>
              {health.outbox?.failed ?? 0}
            </strong>
          </p>
          <p className="flex justify-between">
            <span>Auto-Expire / Print / Outbox:</span>
            <strong>{health.workers?.processOutbox ? "✅ Aktif" : "⚠️ Off"}</strong>
          </p>
        </div>
      </div>

      <div className="p-5 rounded-2xl border border-border-subtle bg-surface space-y-2">
        <div className="flex items-center gap-2 text-xs font-bold text-text-muted uppercase">
          <KeyRound className="w-4 h-4 text-primary-sage" />
          <span>Integrasi Eksternal</span>
        </div>
        <div className="space-y-1 text-xs">
          <p className="flex justify-between">
            <span>Biteship / Xendit / HSIS:</span>
            <strong>
              {health.integrations.biteshipConfigured ? "✅" : "⚠️"} /{" "}
              {health.integrations.xenditConfigured ? "✅" : "⚠️"} /{" "}
              {health.integrations.hsisConfigured ? "✅" : "⚠️"}
            </strong>
          </p>
          <p className="flex justify-between">
            <span>WhatsApp ({health.integrations.whatsappProvider || "MOCK"}):</span>
            <strong>{health.integrations.ownerWaConfigured ? "✅ Owner Set" : "⚠️ Owner Kosong"}</strong>
          </p>
          <p className="flex justify-between">
            <span className="flex items-center gap-1"><Mail className="w-3 h-3" /> SMTP Email:</span>
            <strong>{health.integrations.smtpConfigured ? (isEn ? "✅ Ready" : "✅ Siap") : "⚠️ Belum Set"}</strong>
          </p>
        </div>
      </div>
    </div>
  );
};
