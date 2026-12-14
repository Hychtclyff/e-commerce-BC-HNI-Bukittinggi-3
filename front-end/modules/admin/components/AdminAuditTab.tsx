"use client";

import React, { useMemo, useState } from "react";
import { ChevronDown, ChevronUp, ShieldCheck } from "lucide-react";
import { TijarahBadge } from "@/components/atom/tijarahBadge";
import type { AuditLogItem } from "../api/admin.api";

interface AdminAuditTabProps {
  isEn: boolean;
  auditLogs: AuditLogItem[];
}

export const AdminAuditTab: React.FC<AdminAuditTabProps> = ({ isEn, auditLogs }) => {
  const [search, setSearch] = useState("");
  const [moduleFilter, setModuleFilter] = useState("ALL");
  const [expandedId, setExpandedId] = useState<string | null>(null);

  const modules = useMemo(() => {
    const set = new Set(auditLogs.map((l) => String(l.module || "GENERAL").toUpperCase()));
    return ["ALL", ...Array.from(set)];
  }, [auditLogs]);

  const filtered = useMemo(() => {
    return auditLogs.filter((l) => {
      if (moduleFilter !== "ALL" && String(l.module || "").toUpperCase() !== moduleFilter) return false;
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${l.action} ${l.summary} ${l.actorEmail || ""} ${l.path || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [auditLogs, moduleFilter, search]);

  return (
    <div className="rounded-2xl border border-border-subtle bg-surface p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-text-primary flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-primary-sage" />
            <span>{isEn ? "Security & Data Audit Trail" : "Audit Trail Data Sensitif (Before / After & Payload)"}</span>
          </h2>
          <p className="text-xs text-text-muted">
            Mencatat aktor, HTTP Method &amp; Endpoint, snapshot data <strong>Before vs After</strong>, serta <strong>Payload</strong> (field sensitif otomatis di-redaksi).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={moduleFilter}
            onChange={(e) => setModuleFilter(e.target.value)}
            className="h-8 px-2.5 rounded-lg border border-border-subtle bg-canvas text-xs font-semibold"
          >
            {modules.map((m) => (
              <option key={m} value={m}>{m === "ALL" ? "Semua Modul" : m}</option>
            ))}
          </select>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari aksi, aktor, atau path..."
            className="w-full sm:w-64 h-8 px-3 rounded-lg border border-border-subtle bg-canvas text-xs"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <p className="text-xs text-text-muted py-6 text-center">
          {isEn ? "No audit logs recorded yet." : "Belum ada catatan audit aktivitas."}
        </p>
      ) : (
        <div className="space-y-2.5 max-h-[560px] overflow-y-auto">
          {filtered.map((log) => {
            const hasDiff = Boolean(log.beforeData || log.afterData || log.payload || log.metadata);
            const isExpanded = expandedId === log.id;
            return (
              <div key={log.id} className="p-3.5 rounded-xl border border-border-subtle bg-canvas text-xs space-y-2">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <TijarahBadge tijarahVariant="primary" className="text-[10px]">
                        {log.module}
                      </TijarahBadge>
                      {log.method && (
                        <TijarahBadge tijarahVariant="secondary" className="text-[10px] font-mono">
                          {log.method}
                        </TijarahBadge>
                      )}
                      <span className="font-bold text-text-primary">{log.action}</span>
                      {log.path && (
                        <span className="font-mono text-[10px] text-primary-sage">{log.path}</span>
                      )}
                    </div>
                    <p className="text-text-primary">{log.summary}</p>
                    <p className="text-[10px] font-mono text-text-muted">
                      Aktor: {log.actorEmail || log.actorId || "SYSTEM"} ({log.actorRole || "SYSTEM"}) •{" "}
                      {log.createdAt ? new Date(log.createdAt).toLocaleString(isEn ? "en-US" : "id-ID") : ""}
                    </p>
                  </div>

                  {hasDiff && (
                    <button
                      type="button"
                      onClick={() => setExpandedId(isExpanded ? null : log.id)}
                      className="px-2.5 py-1 rounded-lg border border-border-subtle bg-surface text-[11px] font-semibold flex items-center gap-1 cursor-pointer"
                    >
                      {isExpanded ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      <span>Before / After &amp; Payload</span>
                    </button>
                  )}
                </div>

                {isExpanded && hasDiff && (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1">
                    {log.beforeData && (
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold uppercase text-rose-500">Before</span>
                        <pre className="p-2 rounded-lg bg-slate-950 text-slate-200 text-[10px] font-mono overflow-x-auto max-h-40">
                          {JSON.stringify(log.beforeData, null, 2)}
                        </pre>
                      </div>
                    )}
                    {log.afterData && (
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold uppercase text-emerald-500">After</span>
                        <pre className="p-2 rounded-lg bg-slate-950 text-slate-200 text-[10px] font-mono overflow-x-auto max-h-40">
                          {JSON.stringify(log.afterData, null, 2)}
                        </pre>
                      </div>
                    )}
                    {(log.payload || log.metadata) && (
                      <div className="space-y-1">
                        <span className="text-[10px] font-bold uppercase text-sky-400">Payload / Metadata</span>
                        <pre className="p-2 rounded-lg bg-slate-950 text-slate-200 text-[10px] font-mono overflow-x-auto max-h-40">
                          {JSON.stringify(log.payload || log.metadata, null, 2)}
                        </pre>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
