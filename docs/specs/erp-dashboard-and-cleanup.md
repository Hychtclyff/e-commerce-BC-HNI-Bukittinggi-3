# Spec: ERP Dashboard Implementation, Dead Code Cleanup & Panel Header Standardization

## 1. Goal
1. Menghapus kode mati `cashier` yang tidak digunakan di `StoreDashboard.tsx` dan `StoreSidebarNav.tsx`.
2. Mengimplementasikan data real pada `OverviewPanel.tsx` (`FinancialChart`, `CurrentTrendsWidget`, dan pertumbuhan revenue).
3. Menambahkan menu `auditLogs` ke `StoreSidebarNav.tsx` dan memperbaiki input alasan penolakan di `KasbonPanel.tsx` / `StoreDashboard.tsx`.
4. Merapikan header panel ERP agar responsif, tidak terpotong/berpindah berantakan (`min-w-0`, `flex-wrap`, `shrink-0`), dan konsisten.

## 2. Out of Scope (Pending Sesuai Arahan User)
- **Templates Struk (`templates`)** — ditunda.
- **Hutang Dagang / Purchasing (`purchasing`)** — ditunda.
- **Fitur Restock & Analisis Penyakit (`restock` / `diseaseTrends`)** — ditunda.

## 3. Task Checklist
- [x] **Cleanup `cashier`:** Hapus kode/komentar `cashier` & `CashierShiftBanner` di `StoreDashboard.tsx` dan `StoreSidebarNav.tsx`.
- [x] **Dashboard (`OverviewPanel.tsx`):**
  - [x] Agregasi `financialData` bulanan dari `orders` untuk `<FinancialChart data={financialData} />`.
  - [x] Agregasi `fastMovingHerbs` dari `orders` + `inventory` untuk `<CurrentTrendsWidget />`.
  - [x] Hitung metrik pertumbuhan bulan ini secara dinamis (ganti hardcoded `"+12% bulan ini"`).
- [x] **Audit Logs & Kasbon:**
  - [x] Tambah menu `auditLogs` ke `StoreSidebarNav.tsx`.
  - [x] Perbaiki penolakan kasbon di `KasbonPanel.tsx` agar admin bisa mengisi alasan penolakan (bukan hardcoded di `StoreDashboard.tsx`).
- [x] **Rapikan Header Panel ERP:**
  - [x] Perbaiki layout/wrapping (`min-w-0`, `flex-wrap`, `shrink-0`, hapus duplikasi/tumpukan) pada `ReturnsPanel`, `DeliveryMethodPanel`, `OrdersPanel`, `AuditLogsPanel`, `ContactsPanel`, `DevicesPanel`, `ProductKnowledgePanel`, `ProductKnowledgeEditorView`, `NewsPanel`, `HniVerificationPanel`, `AgentNetworkPanel`.
- [x] **Verification:** `bun x tsc --noEmit` & `bun test` di `front-end/`.
