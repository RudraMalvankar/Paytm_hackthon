/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ink: "#131B2B",
        slatebrand: "#2F4A63",
        bluebrand: "#5B91A3",
        mint: "#CFEAE0",
        paper: "#F7FAF8",
        surface: "#FFFFFF",
        rule: "#D5E0DC",
      },
      fontFamily: {
        sans: ['"Roboto Mono"', '"Nirmala UI"', '"Kohinoor Devanagari"', '"Noto Sans Devanagari"', "ui-monospace", "monospace"],
        mono: ['"Roboto Mono"', '"Nirmala UI"', '"Kohinoor Devanagari"', '"Noto Sans Devanagari"', "ui-monospace", "monospace"],
      },
      borderRadius: {
        ledger: "6px",
      },
    },
  },
  plugins: [],
};
