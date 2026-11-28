import type { Config } from "tailwindcss";

const config: Config = {
  content: [
    "./app/**/*.{ts,tsx}",
    "./components/**/*.{ts,tsx}",
    "./lib/**/*.{ts,tsx}",
  ],
  theme: {
    extend: {
      colors: {
        void: "#05070d",
        panel: "#0a1020",
        edge: "#1d3a5f",
        cyan: "#4de3ff",
        amber: "#ffb347",
        danger: "#ff5a6e",
        ok: "#5dffa8",
      },
      fontFamily: {
        hud: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
      },
      boxShadow: {
        glow: "0 0 18px rgba(77,227,255,.35)",
        "glow-amber": "0 0 18px rgba(255,179,71,.35)",
      },
    },
  },
  plugins: [],
};

export default config;
