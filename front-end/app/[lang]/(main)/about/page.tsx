import { Metadata } from "next";
import { getLocale } from "next-intl/server";
import About from "@/modules/Beranda/about";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const isID = locale === "id";
  return {
    title: isID ? "Tentang BC HNI 3 Bukittinggi | TIJARAH-3" : "About BC HNI 3 Bukittinggi | TIJARAH-3",
    description: isID
      ? "Profil Business Center resmi HNI 3 Bukittinggi, visi misi dakwah ekonomi syariah, dan layanan mitra stokis."
      : "Official profile of Business Center HNI 3 Bukittinggi, sharia economic mission, and stockist partner services.",
    alternates: {
      canonical: `/${locale}/about`,
      languages: { id: "/id/about", en: "/en/about" },
    },
  };
}

export default async function AboutPage() {
  return (
    <About />
  );
}