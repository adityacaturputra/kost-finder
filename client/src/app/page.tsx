import type { Metadata } from "next";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import KosExplorer from "@/components/kos/KosExplorer";

export const metadata: Metadata = {
  title: "Kos Finder — cari kosan di sekitar lokasi mana pun",
  description:
    "Cari kosan dari Google Maps: nama, jarak, nomor telepon, WhatsApp, rating, dan ulasan.",
};

export default function KosPage() {
  return (
    <>
      <Navbar />
      <main className="mx-auto w-full max-w-[1280px] overflow-x-hidden px-4 pt-24 pb-16 sm:px-6">
        <KosExplorer />
      </main>
      <Footer />
    </>
  );
}
