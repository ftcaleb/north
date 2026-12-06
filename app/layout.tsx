import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";

// Self-hosted (the same faces as northtech.africa): Geist for everything, Instrument Serif italic for the turn.
const geist = localFont({
  src: [
    { path: "./fonts/geist-latin-300-normal.woff2", weight: "300" },
    { path: "./fonts/geist-latin-400-normal.woff2", weight: "400" },
    { path: "./fonts/geist-latin-500-normal.woff2", weight: "500" },
  ],
  display: "swap",
  variable: "--font-geist",
});
const serif = localFont({
  src: [{ path: "./fonts/instrument-serif-latin-400-italic.woff2", weight: "400", style: "italic" }],
  display: "swap",
  variable: "--font-instrument-serif",
});

export const metadata: Metadata = {
  title: "NorthTech Desk",
  description: "Private: the live picture of northtech.africa.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: "#121316",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  // Content runs under the notch and home bar; padding keeps it clear (env(safe-area-inset-*)).
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-ZA" className={`${geist.variable} ${serif.variable}`}>
      <body>{children}</body>
    </html>
  );
}
