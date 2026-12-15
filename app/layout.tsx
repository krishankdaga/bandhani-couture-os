import type { Metadata } from "next";
import { Anek_Latin } from "next/font/google";
import "./globals.css";

// Anek Latin, by Ek Type (Mumbai). One variable family carries the whole
// interface; its width axis gives compact, aligned figures for key numbers.
const anek = Anek_Latin({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
  axes: ["wdth"],
});

// Every page is rendered per request: the Content-Security-Policy nonce set in
// middleware.ts can only be applied to Next.js's scripts at request time, and
// all pages are private anyway.
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "Bandhani / Siddhartha Daga", template: "%s | Bandhani / Siddhartha Daga" },
  description: "Bandhani / Siddhartha Daga — Couture Operating System",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={anek.variable}>
      <body>{children}</body>
    </html>
  );
}
