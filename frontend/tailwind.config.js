/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{js,jsx,ts,tsx}"],
  theme: {
    extend: {
      colors: {
        paytm: {
          navy: "#002970",
          cyan: "#00BAF2",
          dark: "#0F172A",
          bg: "#F4F7FA",
        },
      },
    },
  },
  plugins: [],
};
