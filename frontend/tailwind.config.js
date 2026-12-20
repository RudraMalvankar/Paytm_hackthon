/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#002970",
        slatebrand: "#475569",
        bluebrand: "#00BAF2",
        mint: "#E6F7FD",
        paper: "#F4F7FA",
        surface: "#FFFFFF",
        rule: "#E2E8F0",
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans"', '"Noto Sans Devanagari"', '"Nirmala UI"', "system-ui", "-apple-system", "sans-serif"],
        mono: ['"JetBrains Mono"', '"Roboto Mono"', "ui-monospace", "monospace"],
      },
      borderRadius: {
        ledger: "12px",
      },
    },
  },
  plugins: [],
};
