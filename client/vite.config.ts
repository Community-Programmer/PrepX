import path from "path"
import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// Dev API targets. Override either one to develop against a deployed backend,
// e.g. NODE_API_TARGET=https://prepx-tfy9.onrender.com pnpm dev
//
// The catch-all used to point at the deployed Render instance. That meant any
// endpoint added to the local Node server 404'd in dev until it was deployed,
// and Express answers a missing route with an HTML error page — which reaches
// the UI as the confusing "Unexpected token '<', "<!DOCTYPE"... is not valid
// JSON". Defaulting to localhost keeps dev honest about the code you're editing.
const PYTHON_API = process.env.PYTHON_API_TARGET ?? "http://localhost:8000"
const NODE_API = process.env.NODE_API_TARGET ?? "http://localhost:5000"

const toPython = { target: PYTHON_API, changeOrigin: true }

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
  server: {
    proxy: {
      // FastAPI (python-server)
      "/api/ai-tutor": toPython,
      "/api/career": toPython,
      "/api/pdf-chat": toPython,
      "/api/interviews": toPython,
      "/api/livekit": toPython,
      "/api/results": toPython,
      "/api/code": toPython,
      "/api/jobs": toPython,

      // Everything else — /api/auth and /api/courses — is the Node server.
      "/api": {
        target: NODE_API,
        changeOrigin: true,
      },
    },
  },
})