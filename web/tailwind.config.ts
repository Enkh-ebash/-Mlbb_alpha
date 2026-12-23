import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: "#07060E",
        surface: "#0F0D1C",
        "surface-variant": "#1A1530",
        primary: "#8B5CF6",
        azure: "#3B82F6",
        teal: "#10B981",
        coral: "#F43F5E",
        orange: "#F97316",
        gold: "#F59E0B",
        "text-primary": "#F3F2FA",
        "text-secondary": "#9B97B5",
      },
      fontFamily: {
        display: ["var(--font-rajdhani)", "var(--font-exo2)", "sans-serif"],
        body: ["var(--font-rajdhani)", "var(--font-exo2)", "sans-serif"],
      },
    },
  },
  plugins: [],
};

export default config;
