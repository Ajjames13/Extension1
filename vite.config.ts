import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { resolve } from "path";

const root = __dirname;

export default defineConfig({
  base: "./",
  plugins: [react()],
  build: {
    rollupOptions: {
      input: {
        popup: resolve(root, "popup.html"),
        dashboard: resolve(root, "dashboard.html"),
        editor: resolve(root, "editor.html"), 
        offscreen: resolve(root, "src/offscreen.html"),
        service_worker: resolve(root, "src/background/service-worker.ts"),
        overlay: resolve(root, "src/content/overlay.ts")
      },
      output: {
        entryFileNames: (chunkInfo) => {
          if (chunkInfo.name === 'service_worker') return 'service-worker.js';
          if (chunkInfo.name === 'overlay') return 'assets/overlay.js';
          return 'assets/[name]-[hash].js';
        }
      }
    }
  },
  server: {
    headers: {
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Cross-Origin-Embedder-Policy': 'require-corp',
    },
  },
});