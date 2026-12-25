import { fileURLToPath, URL } from 'node:url'
import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

function isLoopbackOrTailscaleIp(rawIp: string | undefined): boolean {
  if (!rawIp) return false
  const ip = rawIp.trim().toLowerCase().replace(/^::ffff:/, '')
  if (ip === '127.0.0.1' || ip === '::1' || ip.startsWith('127.')) return true
  if (ip.startsWith('fd7a:115c:a1e0:')) return true
  const m = /^100\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(ip)
  if (m) {
    const second = Number(m[1])
    return second >= 64 && second <= 127
  }
  return false
}

function tailscaleAccessGuard(): Plugin {
  return {
    name: 'tailscale-access-guard',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!isLoopbackOrTailscaleIp(req.socket.remoteAddress)) {
          res.statusCode = 403
          res.setHeader('Content-Type', 'text/plain; charset=utf-8')
          res.end('Forbidden: chi cho phep truy cap qua localhost hoac mang ao noi bo Tailscale.')
          return
        }
        next()
      })
    },
  }
}

/**
 * Base URL của API là đường dẫn tương đối `/api/v1` cùng origin (doc/14 mục 3.2):
 * trong k8s và Compose, nginx của ris-frontend proxy `/api/` sang backend nên không cần CORS.
 * Khi chạy `npm run dev`, proxy dưới đây thay vai trò của nginx.
 */
export default defineConfig({
  plugins: [react(), tailwindcss(), tailscaleAccessGuard()],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  // Phục vụ bản build (dist) cho https://mri.dtree.dev qua Cloudflare Tunnel.
  preview: {
    port: 5373,
    strictPort: true,
    host: '127.0.0.1',
    allowedHosts: ['mri.dtree.dev', 'localhost', '127.0.0.1'],
    proxy: {
      '/api': {
        target: process.env.VITE_DEV_API_TARGET ?? 'http://localhost:8091',
        changeOrigin: true,
        // Cùng origin qua tunnel nên bỏ Origin để backend không áp CORS (403).
        configure: (proxy) => {
          proxy.on('proxyReq', (proxyReq) => proxyReq.removeHeader('origin'))
        },
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
    host: '0.0.0.0',
    allowedHosts: ['localhost', '127.0.0.1', '100.122.20.94', '1ada2000', '.ts.net'],
    proxy: {
      '/api': {
        target: process.env.VITE_DEV_API_TARGET ?? 'http://localhost:8091',
        changeOrigin: true,
      },
    },
  },
})
