import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";

// The OFL requires the license to ship with the font files; minified CSS drops its header.
const pretendardLicense: Plugin = {
  name: "pretendard-license",
  apply: "build",
  generateBundle() {
    this.emitFile({
      type: "asset",
      fileName: "third-party-licenses/pretendard.txt",
      source: readFileSync("node_modules/pretendard/dist/LICENSE.txt"),
    });
  },
};

export default defineConfig({
  root: "apps/web",
  build: { outDir: "dist", emptyOutDir: true },
  plugins: [pretendardLicense],
  server: { proxy: { "/api": "http://localhost:8080" } },
});
