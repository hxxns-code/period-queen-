/** @type {import('tailwindcss').Config} */
const ch = (v) => `rgb(var(--${v}) / <alpha-value>)`;
export default {
  content: ["./index.html", "./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        ivory: ch("ivory"), paper: ch("paper"), ink: ch("ink"), "ink-soft": ch("ink-soft"), line: ch("line"),
        gold: ch("gold"), "gold-deep": ch("gold-deep"), sage: ch("sage"), "sage-deep": ch("sage-deep"), warn: ch("warn"), danger: ch("danger"),
        accent: ch("accent"), "accent-soft": ch("soft"), tint: ch("tint"), "accent-deep": ch("deep"), glow: ch("glow"),
      },
      fontFamily: {
        display: ['"Cormorant Garamond"', "Georgia", "serif"],
        quran: ["'Amiri Quran'", "'Traditional Arabic'", "serif"],
        sans: ['"Inter Variable"', "system-ui", "-apple-system", "sans-serif"],
      },
      fontSize: { label: ["0.6875rem", { lineHeight: "1rem", letterSpacing: "0.12em" }] },
      borderRadius: { petal: "1.75rem", pill: "999px" },
      boxShadow: {
        petal: "0 1px 0 rgb(255 255 255 / .7) inset, 0 18px 40px -22px rgb(var(--deep) / .45)",
        lift: "0 24px 60px -24px rgb(var(--deep) / .55)",
      },
    },
  },
  plugins: [],
};
