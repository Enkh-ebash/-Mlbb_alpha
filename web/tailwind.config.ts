import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        bg: "#0F0B1F",
        surface: "#1A1332",
        "surface-variant": "#2A1E4E",
        primary: "#A24BFF",
        magenta: "#E15BFF",
        teal: "#3DDC97",
        coral: "#FF6B6B",
        gold: "#E8B14A",
        "text-primary": "#F5F5FA",
        "text-secondary": "#A89CC8",
      },
      fontFamily: {
        display: ["var(--font-unbounded)"],
        body: ["var(--font-inter)"],
      },
    },
  },
  plugins: [],
};

export default config;
