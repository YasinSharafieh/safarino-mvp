/** @type {import('tailwindcss').Config} */
module.exports = {
  content: [
    "./app/**/*.{js,ts,jsx,tsx,mdx}",
    "./components/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Vazirmatn", "ui-sans-serif", "system-ui", "Segoe UI", "sans-serif"],
      },
      /**
       * The palette is «غروب بنفش» — a violet sky with coral, pink and amber.
       *
       * The whole site already speaks in these five names (cyan, sky, teal,
       * turquoise, saffron), so re-mapping the scales here re-themes every page
       * at once, instead of leaving one forgotten panel in the old colours.
       * Emerald (success) and rose (error) keep their meaning.
       */
      colors: {
        /*
         * «آبی جاده، نارنجی مقصد» — the palette is the logo.
         *
         * The mark is a blue road that folds into an S, a blue map pin and an
         * orange paper plane; the wordmark is the same two colours. Every page
         * already speaks in five scale names (cyan, sky, teal, turquoise,
         * saffron), so re-mapping those five here repaints the whole product at
         * once — no component had to be renamed, and nothing can be left behind
         * in the old violet.
         *
         *   cyan / sky   → the road blue   (#0B4FB3 → #2E8CF5)
         *   teal         → the paper plane (#FF6B18 … coral)
         *   turquoise    → the sun         (amber)
         *   saffron      → warm accent
         * Emerald (success) and rose (error) keep their meaning.
         */
        night: {
          950: "#06152e",
          900: "#0a2249",
          800: "#0e2f5e",
          700: "#123c75",
          600: "#17498c",
        },
        cyan: {
          50: "#eef6ff",
          100: "#d9eaff",
          200: "#b6d6ff",
          300: "#82bbff",
          400: "#4a9bfb",
          500: "#2180ee",
          600: "#0f68d6",
          700: "#0b4fb3",
          800: "#0a3f8d",
          900: "#0a346f",
          950: "#06214a",
        },
        sky: {
          50: "#f0f7ff",
          100: "#e0efff",
          200: "#c1deff",
          300: "#93c5fd",
          400: "#5aa9f8",
          500: "#2e8cf5",
          600: "#1a72dc",
          700: "#1459b4",
          800: "#12488f",
          900: "#123d75",
          950: "#0a2649",
        },
        teal: {
          50: "#fff5ed",
          100: "#ffe8d5",
          200: "#ffcda6",
          300: "#ffab73",
          400: "#ff8b45",
          500: "#ff6b18",
          600: "#f25505",
          700: "#c93f08",
          800: "#a0330f",
          900: "#812c10",
          950: "#461306",
        },
        turquoise: {
          50: "#fffbeb",
          100: "#fff3c6",
          200: "#ffe488",
          300: "#ffd04a",
          400: "#ffb81c",
          500: "#f99c05",
          600: "#dd7602",
          700: "#b75306",
          800: "#94400c",
          900: "#7a360d",
          950: "#461a03",
        },
        saffron: {
          300: "#ffc98a",
          400: "#ffab5c",
          500: "#ff8b33",
          600: "#f26a12",
        },
      },
      boxShadow: {
        glow: "0 18px 50px -22px rgba(11, 79, 179, 0.55)",
        warm: "0 18px 50px -22px rgba(255, 107, 24, 0.5)",
        card: "0 24px 60px -30px rgba(6, 21, 46, 0.75)",
      },
      keyframes: {
        float: {
          "0%, 100%": { transform: "translateY(0px)" },
          "50%": { transform: "translateY(-14px)" },
        },
        shine: {
          "0%": { backgroundPosition: "200% center" },
          "100%": { backgroundPosition: "-200% center" },
        },
      },
      animation: {
        float: "float 7s ease-in-out infinite",
        shine: "shine 6s linear infinite",
      },
    },
  },
  plugins: [],
};
