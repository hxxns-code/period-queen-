/** @type {import('tailwindcss').Config} */
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        cream: "#FFF9F3", blush: "#F8DDE3", powder: "#FBE9EE", lavender: "#E6DDF3", lilac: "#C9B6E4",
        champagne: "#F3E3C3", gold: "#B8975A", rose: "#C98A98", plum: "#4A2B45",
        accent: "rgb(var(--accent) / <alpha-value>)", "accent-soft": "rgb(var(--accent-soft) / <alpha-value>)",
      },
      fontFamily: { display: ['"Cormorant Garamond"', "Georgia", "serif"], sans: ["Inter", "system-ui", "sans-serif"] },
      boxShadow: { soft: "0 8px 30px -12px rgba(74,43,69,.25)" },
    },
  },
  plugins: [],
};
