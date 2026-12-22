import type { Metadata } from "next";
import { AppPreferencesProvider } from "@/lib/app-preferences";
import "./globals.css";

export const metadata: Metadata = {
  title: "BunniesCH Tip",
  description: "ส่งกำลังใจให้บันนี่ที่ Bunny’s Cafe ผ่าน PromptPay และแจ้งเตือนบนสตรีม",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="th">
      <body><AppPreferencesProvider>{children}</AppPreferencesProvider></body>
    </html>
  );
}
