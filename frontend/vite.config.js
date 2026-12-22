import http from "node:http";
import https from "node:https";
import { defineConfig, loadEnv } from "vite";

function createApiProxy(target) {
  const agent = target.startsWith("https://")
    ? new https.Agent({ keepAlive: false })
    : new http.Agent({ keepAlive: false });

  return {
    "/api": {
      target,
      changeOrigin: true,
      agent,
      configure(proxy) {
        proxy.on("error", (_error, _req, res) => {
          if (res && !res.headersSent && typeof res.writeHead === "function") {
            res.writeHead(502, { "Content-Type": "application/json" });
            res.end(
              JSON.stringify({
                error: "Backend server is unavailable. Please try again.",
              }),
            );
          }
        });
      },
    },
  };
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  const port = Number(env.FRONTEND_PORT) || 3005;
  const apiProxyTarget = env.API_PROXY_TARGET || "http://localhost:3006";
  const proxy = createApiProxy(apiProxyTarget);

  return {
    server: {
      port,
      strictPort: true,
      proxy,
    },
    preview: {
      port,
      strictPort: true,
      proxy,
    },
  };
});
