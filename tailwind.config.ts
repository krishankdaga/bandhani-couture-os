import type { Config } from "tailwindcss";

export default {
  content: ["./app/**/*.{js,ts,jsx,tsx,mdx}", "./components/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-sans)", "ui-sans-serif", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        display: ["var(--font-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        // The sign-in page keeps the original brand typefaces (loaded in app/(auth)/layout.tsx).
        "login-sans": ["var(--font-login-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        "login-display": ["var(--font-login-display)", "Georgia", "Cambria", "Times New Roman", "serif"],
      },
      // Colour carries meaning only: indigo for action and selection, red /
      // amber / green for delivery health, neutrals for everything else.
      // Legacy names (wine, accent, sand, gold) are remapped so existing class
      // usages adopt the palette without touching every file.
      colors: {
        ink: "#1C1C1A", // primary text
        muted: "#6B6A65", // secondary text
        line: "#E3E2DE", // borders and dividers
        sand: "#F5F5F3", // app canvas
        wine: "#23397A", // primary: natural indigo (neel)
        "wine-dark": "#1A2C61", // primary hover / pressed
        tint: "#ECEFF7", // selected rows, active nav
        accent: "#3D55A8", // focus rings
        "accent-deep": "#23397A", // links
        gold: "#6B6A65", // retired accent; kept as a neutral for safety
      },
      boxShadow: {
        card: "none",
        "card-lg": "none",
        pop: "0 1px 2px rgba(28,28,26,.06), 0 8px 24px rgba(28,28,26,.12)",
      },
      keyframes: {
        "fade-in": { from: { opacity: "0" }, to: { opacity: "1" } },
        "scale-in": {
          from: { opacity: "0", transform: "translateY(-4px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "slide-up": {
          from: { opacity: "0", transform: "translateY(8px)" },
          to: { opacity: "1", transform: "translateY(0)" },
        },
        "slide-in-right": {
          from: { transform: "translateX(100%)" },
          to: { transform: "translateX(0)" },
        },
        shimmer: { "100%": { transform: "translateX(100%)" } },
      },
      animation: {
        "fade-in": "fade-in .14s ease-out",
        "scale-in": "scale-in .14s ease-out",
        "slide-up": "slide-up .18s ease-out",
        "slide-in-right": "slide-in-right .22s cubic-bezier(.32,.72,0,1)",
      },
    },
  },
  plugins: [],
} satisfies Config;
