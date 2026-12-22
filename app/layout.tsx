import type React from "react";
import type { Metadata, Viewport } from "next";
import { Baloo_2, Nunito } from "next/font/google";
import { GeistMono } from "geist/font/mono";
import { AppWrapper } from "@/components/app-wrapper";
import "./globals.css";

const nunito = Nunito({ subsets: ["latin"], display: "swap" });
const baloo = Baloo_2({ subsets: ["latin"], weight: ["600", "700", "800"], display: "swap" });

export const metadata: Metadata = {
  title: "Gold Miner Classic",
  description: "Gold Miner Classic — a classic mining arcade game for Pi Network",
    generator: 'v0.app'
};

export const viewport: Viewport = {
  themeColor: "#3a2415",
  width: "device-width",
  initialScale: 1,
  userScalable: false,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="bg-background">
      <head>
        <style>{`
html {
  font-family: ${nunito.style.fontFamily};
  --font-gm-sans: ${nunito.style.fontFamily};
  --font-gm-display: ${baloo.style.fontFamily};
  --font-gm-mono: ${GeistMono.style.fontFamily};
}
        `}</style>
      </head>
      <body>
        <AppWrapper>{children}</AppWrapper>
      </body>
    </html>
  );
}
