import type { ReactNode } from "react";
import { Libre_Baskerville, Poppins } from "next/font/google";

// The sign-in page keeps the original brand typefaces from bandhaniindia.com:
// Poppins for text and Libre Baskerville for the headline. They load only here.
const poppins = Poppins({ subsets: ["latin"], variable: "--font-login-sans", display: "swap", weight: ["400", "500", "600", "700"] });
const baskerville = Libre_Baskerville({ subsets: ["latin"], variable: "--font-login-display", display: "swap", weight: ["400", "700"] });

export default function AuthLayout({ children }: { children: ReactNode }) {
  return <div className={`${poppins.variable} ${baskerville.variable} font-login-sans`}>{children}</div>;
}
