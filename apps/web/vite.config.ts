import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import stylex from "@stylexjs/unplugin";
import tailwindcss from "@tailwindcss/vite";
import { fumadocsMdx } from "fumadocs-mdx/vite";

export default defineConfig({
  plugins: [fumadocsMdx(), stylex.vite({ useCSSLayers: true }), react(), tailwindcss()],
  resolve: {
    noExternal: ["fumadocs-core", "fumadocs-ui"],
  },
  server: {
    port: 5173,
    proxy: {
      "/graphql": {
        target: "http://localhost:3000",
        ws: true,
      },
      "/health": "http://localhost:3000",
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
    },
  },
});
