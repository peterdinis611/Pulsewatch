import { existsSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import stylex from "@stylexjs/unplugin";
import tailwindcss from "@tailwindcss/vite";
import { fumadocsMdx } from "fumadocs-mdx/vite";
import { resolvePulsewatchApiOrigin } from "./pulsewatch-api";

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

function watchPulsewatchApi(getOrigin: () => string, setOrigin: (origin: string) => void): Plugin {
  return {
    name: "pulsewatch-api-origin",
    configureServer() {
      const timer = setInterval(() => {
        void resolvePulsewatchApiOrigin().then((origin) => {
          if (origin !== getOrigin()) {
            setOrigin(origin);
          }
        });
      }, 60_000);
      timer.unref();
    },
    configurePreviewServer() {
      const timer = setInterval(() => {
        void resolvePulsewatchApiOrigin().then((origin) => {
          if (origin !== getOrigin()) {
            setOrigin(origin);
          }
        });
      }, 60_000);
      timer.unref();
    },
  };
}

export default defineConfig(async () => {
  let apiOrigin = await resolvePulsewatchApiOrigin();
  const apiProxy = {
    target: apiOrigin,
    changeOrigin: true,
    ws: true,
    router: () => apiOrigin,
  };
  return {
    plugins: [
      watchPulsewatchApi(
        () => apiOrigin,
        (origin) => {
          apiOrigin = origin;
          apiProxy.target = origin;
        },
      ),
      missingAssetNotFound(),
      fumadocsMdx(),
      stylex.vite({ useCSSLayers: true }),
      react(),
      tailwindcss(),
    ],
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
        "/graphql": apiProxy,
        "/health": apiProxy,
        "/heartbeat": apiProxy,
        "/export": apiProxy,
        "/public": apiProxy,
        "/workspace": apiProxy,
      },
    },
    preview: {
      port: 4173,
      proxy: {
        "/graphql": apiProxy,
        "/health": apiProxy,
        "/heartbeat": apiProxy,
        "/export": apiProxy,
        "/public": apiProxy,
        "/workspace": apiProxy,
      },
    },
  };
});
