import { readFileSync } from 'node:fs'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

// Cross-origin isolation enables SharedArrayBuffer, which lets the ONNX WASM
// runtime use multiple threads. Production hosts need the same two headers.
const isolationHeaders = {
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Embedder-Policy': 'require-corp',
}

/** The headers public/_headers sends on every page, so `npm run preview` matches production. */
function productionHeaders() {
  const headers: Record<string, string> = {}
  let inAllPages = false
  for (const line of readFileSync('public/_headers', 'utf8').split('\n')) {
    if (!line.startsWith(' ')) inAllPages = line.trim() === '/*'
    else if (inAllPages) {
      const at = line.indexOf(':')
      headers[line.slice(0, at).trim()] = line.slice(at + 1).trim()
    }
  }
  return headers
}

export default defineConfig({
  plugins: [react()],
  // Saved collages belong to the address, port included, so the port stays fixed.
  server: { port: 5183, strictPort: true, headers: isolationHeaders },
  preview: { headers: productionHeaders() },
  worker: { format: 'es' },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
})
