import type { Config } from "tailwindcss";

const config: Config = {
  content: ["./src/**/*.{js,ts,jsx,tsx,mdx}"],
  theme: {
    extend: {
      colors: {
        ink: "#000000",
        panel: "#0A0A0A",
        glass: "#141414",
        gold: "rgb(var(--gold-rgb) / <alpha-value>)",
        ivory: "#F5F5F5",
        line: "#1F1F1F",
      },
      fontFamily: {
        display: ["Georgia", "Times New Roman", "serif"],
        sans: ["Arial", "Helvetica", "sans-serif"],
      },
      boxShadow: {
        gold: "0 0 42px rgba(212, 175, 55, 0.14)",
      },
    },
  },
  plugins: [],
};

export default config;