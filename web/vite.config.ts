import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// GitHub Pages serves the app at /tape/; routes live in the hash so deep links work there.
export default defineConfig({
  base: process.env.VITE_BASE ?? "/tape/",
  plugins: [react()],
  build: { target: "es2022" },
});
