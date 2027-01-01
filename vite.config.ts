import fs from "fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";

type LocalProxyFile = {
  target?: string;
  cookieDomainRewrite?: string;
};

/** Optional gitignored `vite.proxy.local.json` — used only by `vite dev`, never by production builds. */
function loadLocalDevProxy(): Record<string, object> | undefined {
  const file = path.resolve(__dirname, "vite.proxy.local.json");
  if (!fs.existsSync(file)) return undefined;
  try {
    const local = JSON.parse(fs.readFileSync(file, "utf8")) as LocalProxyFile;
    const target = typeof local.target === "string" ? local.target.trim() : "";
    if (!target) return undefined;
    const platformProxy = {
      target,
      changeOrigin: true,
      secure: true,
      cookieDomainRewrite: local.cookieDomainRewrite ?? "localhost",
    };
    return {
      "/workflow.exec": platformProxy,
      "/sys": platformProxy,
      "/user": platformProxy,
      "/general.googleapidatauser": platformProxy,
    };
  } catch (e) {
    console.warn("Could not read vite.proxy.local.json:", e);
    return undefined;
  }
}

// https://vitejs.dev/config/
// Built asset URLs: /app/hms/assets/… (files live under app/hms/).
// Browser URL: https://host/app/hms/#/…
//
// `vite build --mode server` → single bundle, no minify (pharmacy-style; fast on low-RAM hosts).
export default defineConfig(({ mode }) => {
  const serverBuild = mode === "server";
  const localProxy = loadLocalDevProxy();

  return {
    base: "/app/hms/",
    server: {
      host: "::",
      port: 8080,
      hmr: {
        overlay: false,
      },
      // Pre-transform route pages at startup so the first menu click doesn't compile hundreds of modules on demand.
      warmup: {
        clientFiles: ["./src/pages/*.tsx"],
      },
      ...(localProxy ? { proxy: localProxy } : {}),
    },
    plugins: [react()],
    resolve: {
      alias: {
        "@": path.resolve(__dirname, "./src"),
      },
    },
    build: {
      sourcemap: false,
      reportCompressedSize: false,
      cssCodeSplit: !serverBuild,
      minify: serverBuild ? false : "esbuild",
      chunkSizeWarningLimit: 2000,
      rollupOptions: {
        maxParallelFileOps: serverBuild ? 1 : 2,
        // Do NOT split React/Radix into separate manualChunks — Radix then loads
        // without React and crashes with: Cannot read properties of undefined (reading 'forwardRef').
        ...(serverBuild
          ? {
              output: {
                inlineDynamicImports: true,
              },
            }
          : {}),
      },
    },
  };
});
