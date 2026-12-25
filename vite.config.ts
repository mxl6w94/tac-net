import { readFileSync, writeFileSync } from "fs";
import { resolve } from "path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const page = (p: string) => resolve(import.meta.dirname, p);

/** GitHub Pages serves the built site from this folder. */
const PAGES_BASE = "/tac-net/";

/** Files in public/ are copied as they are, so fix the manifest's paths here. */
const manifestPaths = {
  name: "manifest-paths",
  apply: "build" as const,
  closeBundle() {
    const file = page("dist/manifest.json");
    const json = readFileSync(file, "utf8");
    writeFileSync(file, json.replace(/": "\//g, `": "${PAGES_BASE}`));
  },
};

export default defineConfig(({ command, isPreview }) => ({
  base: command === "build" || isPreview ? PAGES_BASE : "/",
  plugins: [react(), manifestPaths],
  build: {
    rollupOptions: {
      input: {
        background: page("background.html"),
        menu: page("menu.html"),
        panel: page("panel.html"),
        demo: page("demo.html"),
        sheet: page("sheet.html"),
      },
    },
  },
  server: { cors: true },
}));
