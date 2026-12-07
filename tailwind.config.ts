import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        canvas: "#F4F5FA",
        ink: "#181826",
        muted: "#6E7185",
        midnight: "#14112E",
        midnightLight: "#1B1638",
        limeAccent: "#C7E84A",
        limeHover: "#D4F24E",
        indigoAccent: "#6366F1",
        tealAccent: "#5CB8A6",
      },
      fontFamily: {
        sans: ["var(--font-sans)", "Plus Jakarta Sans", "Inter", "system-ui", "sans-serif"],
        serif: ["var(--font-serif)", "Instrument Serif", "Georgia", "serif"],
      },
      borderRadius: {
        bento: "22px",
      },
      boxShadow: {
        bento: "0 8px 30px rgba(20, 17, 46, 0.045)",
        rail: "0 20px 50px rgba(20, 17, 46, 0.22)",
      },
    },
  },
  plugins: [],
};

export default config;
