import type { Metadata, Viewport } from "next";
import { Newsreader, Playfair_Display } from "next/font/google";
import "./globals.css";
import SiteHeader from "@/components/SiteHeader";
import BottomNav from "@/components/BottomNav";
import MiniPlayer from "@/components/MiniPlayer";
import SiteFooter from "@/components/SiteFooter";
import "./neon-home.css";
import "./genre-tags.css";
import "./browse-grid.css";
import "./buttons.css";
import "./player.css";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";
import { GoogleTagManagerNoScript, GoogleTagManagerScript } from "@/components/GoogleTagManager";

const playfair = Playfair_Display({ subsets: ["latin"], variable: "--font-playfair" });
const newsreader = Newsreader({ subsets: ["latin"], variable: "--font-newsreader", axes: ["opsz"] });

// Canonical public domain; override with NEXT_PUBLIC_SITE_URL.
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || "https://www.needlesslyengineeredonlinenetwork.com";
const SITE_DESCRIPTION = "Generate podcast episodes from Markdown briefings.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: "NEON Podcasts",
  description: SITE_DESCRIPTION,
  openGraph: {
    type: "website",
    siteName: "NEON Podcasts",
    title: "NEON Podcasts",
    description: SITE_DESCRIPTION,
    images: [{ url: "/og-image.png", width: 1200, height: 630, alt: "The NEON network mark" }],
  },
  twitter: {
    card: "summary_large_image",
    title: "NEON Podcasts",
    description: SITE_DESCRIPTION,
    images: ["/og-image.png"],
  },
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "NEON Podcasts",
  },
  icons: {
    icon: [
      { url: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
    ],
  },
};

export const viewport: Viewport = {
  themeColor: "#183341",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    // One look: the navy theme with cream and gold accents.
    <html lang="en" data-theme="dark" className={`${playfair.variable} ${newsreader.variable}`}>
      <body className="edged">
        <GoogleTagManagerNoScript />
        <GoogleTagManagerScript />
        <ServiceWorkerRegister />
        <SiteHeader />
        {children}
        <SiteFooter />
        <MiniPlayer />
        <BottomNav />
      </body>
    </html>
  );
}
