import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { handleApi } from './server/api.mjs';

export default defineConfig({
  plugins: [
    react(),
    {
      name: 'speaklab-local-api',
      configureServer(server) {
        server.middlewares.use((req, res, next) => {
          if (req.url && req.url.startsWith('/api/')) {
            handleApi(req, res, next).catch((error) => {
              console.error('[api]', error);
              if (!res.headersSent) {
                res.writeHead(500, { 'Content-Type': 'application/json' });
                res.end(JSON.stringify({ error: String(error?.message || error) }));
              }
            });
            return;
          }
          next();
        });
      },
    },
  ],
  server: {
    host: '127.0.0.1',
    port: 5188,
    strictPort: false,
  },
  preview: {
    host: '127.0.0.1',
    port: 5188,
  },
});
