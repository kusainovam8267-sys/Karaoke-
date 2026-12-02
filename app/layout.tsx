import type { Metadata, Viewport } from "next";
import Nav from "@/components/Nav";
import RegisterSW from "@/components/RegisterSW";
import SyncProvider from "@/components/SyncProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "LyriLingo — учим языки с песнями",
  description: "AI-караоке: пой под минус, читай двойные субтитры и разбирай сленг с виртуальным носителем языка.",
  manifest: "/manifest.webmanifest",
  appleWebApp: { capable: true, title: "LyriLingo", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#0f0d1a",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ru">
      <body>
        <RegisterSW />
        <SyncProvider />
        <Nav />
        <main className="main">{children}</main>
      </body>
    </html>
  );
}
