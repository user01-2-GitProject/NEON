import type { Metadata } from "next";
import "./globals.css";

const origin = process.env.NEXT_PUBLIC_APP_URL || "https://neon-podcasts.vercel.app";

export const metadata: Metadata = {
  metadataBase: new URL(origin),
  title: {
    default: "NEON Podcasts",
    template: "%s | NEON",
  },
  description: "Robot-made podcasts, openly. Generate, host, and distribute podcasts from Markdown briefings.",
  keywords: ["podcast", "AI", "generative", "Markdown", "TTS", "text-to-speech", "NEON", "automation"],
  authors: [{ name: "NEON" }],
  creator: "NEON",
  publisher: "NEON",
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-video-preview": -1,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
  openGraph: {
    type: "website",
    locale: "en_US",
    url: origin,
    siteName: "NEON",
    title: "NEON Podcasts",
    description: "Robot-made podcasts, openly. Generate, host, and distribute podcasts from Markdown briefings.",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        alt: "NEON Podcasts",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: "@neonpodcasts",
    creator: "@neonpodcasts",
    title: "NEON Podcasts",
    description: "Robot-made podcasts, openly. Generate, host, and distribute podcasts from Markdown briefings.",
    images: ["/og-image.png"],
  },
  icons: {
    icon: "/favicon.ico",
    shortcut: "/favicon-16x16.png",
    apple: "/apple-touch-icon.png",
  },
  manifest: "/site.webmanifest",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="dns-prefetch" href="https://api.openai.com" />
        <link rel="dns-prefetch" href="https://api.elevenlabs.io" />
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
      </head>
      <body>{children}</body>
    </html>
  );
}