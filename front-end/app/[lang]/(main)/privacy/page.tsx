import React from "react";
import { getLocale } from "next-intl/server";
import { PolicyPageShell } from "@/components/molecules/PolicyPageShell";

export default async function PrivacyPage() {
  const locale = await getLocale();
  const isEn = locale === "en";

  return (
    <PolicyPageShell
      badge="PRIVACY"
      title={isEn ? "Privacy Policy" : "Kebijakan Privasi"}
      subtitle={
        isEn
          ? "How Tijarah BC HNI Bukittinggi 3 collects, protects, and uses your personal and transaction data."
          : "Bagaimana Tijarah BC HNI Bukittinggi 3 mengumpulkan, melindungi, dan menggunakan data pribadi serta transaksi Anda."
      }
      updatedAt={isEn ? "Effective Nov 2026" : "Berlaku Nov 2026"}
      backLabel={isEn ? "Back to Home" : "Kembali ke Beranda"}
      sections={[
        {
          heading: isEn ? "1. Data We Collect" : "1. Data yang Kami Kumpulkan",
          body: [
            isEn
              ? "We collect account details (name, email, phone number), shipping addresses, HNI Member ID (for point & agent verification), and order history solely to fulfill your orders."
              : "Kami mengumpulkan data akun (nama, email, nomor HP), alamat pengiriman, ID Mitra HNI (untuk verifikasi agen & poin), dan riwayat pesanan semata-mata untuk memproses transaksi Anda.",
          ],
        },
        {
          heading: isEn ? "2. Payment & Third-Party Integrations" : "2. Keamanan Pembayaran & Integrasi Pihak Ketiga",
          body: [
            isEn
              ? "Online payments are processed securely through Xendit. Tijarah does not store your card or banking credentials."
              : "Pembayaran online diproses secara aman melalui gateway Xendit. Tijarah tidak menyimpan kredensial kartu atau perbankan Anda.",
            isEn
              ? "Order shipping and tracking details are shared with Biteship/courier partners, order notifications may be delivered via WhatsApp, and HNI member points/membership validation are synced with HSIS."
              : "Data pengiriman dan pelacakan diteruskan ke mitra ekspedisi melalui Biteship, notifikasi status pesanan dapat dikirim melalui WhatsApp, dan validasi keanggotaan serta poin TP mitra HNI disinkronkan dengan sistem HSIS.",
          ],
        },
      ]}
    />
  );
}
