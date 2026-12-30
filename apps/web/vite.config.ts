import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import stylex from "@stylexjs/unplugin";
import tailwindcss from "@tailwindcss/vite";
import { fumadocsMdx } from "fumadocs-mdx/vite";

function missingAssetNotFound(): Plugin {
  return {
    name: "missing-asset-404",
    configurePreviewServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url?.split("?")[0] ?? "";
        if (!url.startsWith("/assets/")) {
          next();
          return;
        }
        const file = join(server.config.root, "dist", url);
        if (!existsSync(file)) {
          res.statusCode = 404;
          res.setHeader("Content-Type", "text/plain; charset=utf-8");
          res.end("Not found");
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [missingAssetNotFound(), fumadocsMdx(), stylex.vite({ useCSSLayers: true }), react(), tailwindcss()],
  build: {
    emptyOutDir: false,
  },
  resolve: {
    alias: [
      {
        find: /^cookie$/,
        replacement: fileURLToPath(new URL("./src/shims/cookie.ts", import.meta.url)),
      },
      {
        find: /^set-cookie-parser$/,
        replacement: fileURLToPath(new URL("./src/shims/set-cookie-parser.ts", import.meta.url)),
      },
    ],
    noExternal: ["fumadocs-core", "fumadocs-ui"],
  },
  optimizeDeps: {
    include: ["cookie", "set-cookie-parser", "react-router", "react-router-dom"],
  },
  server: {
    port: 5173,
    proxy: {
      "/graphql": {
        target: "http://localhost:3000",
        ws: true,
      },
      "/health": "http://localhost:3000",
      "/heartbeat": "http://localhost:3000",
      "/export": "http://localhost:3000",
    },
  },
  preview: {
    port: 4173,
    proxy: {
      "/graphql": {
        target: "http://localhost:3000",
        ws: true,
      },
      "/health": "http://localhost:3000",
      "/heartbeat": "http://localhost:3000",
      "/export": "http://localhost:3000",
    },
  },
});
