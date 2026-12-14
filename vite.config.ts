/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";
import { handleApiRequest } from "./server/app.ts";

// Mounts the real API handlers on the Vite dev server, so `npm run dev` is one process on one port
// with hot reload. Production uses server/index.ts instead.
function apiDevServer(): Plugin {
  return {
    name: "bcn-api-dev-server",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        if (!handleApiRequest(request, response)) next();
      });
    }
  };
}

export default defineConfig({
  plugins: [react(), apiDevServer()],
  server: { port: 4000, strictPort: true },
  test: {
    unstubGlobals: true,
    projects: [
      {
        extends: true,
        test: { name: "server", include: ["server/**/*.test.ts"], environment: "node" }
      },
      {
        extends: true,
        test: { name: "ui", include: ["src/**/*.test.{ts,tsx}"], environment: "jsdom", setupFiles: ["./src/test/setup.ts"] }
      }
    ]
  }
});
