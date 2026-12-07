import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import itunesHandler from './api/itunes.js';

function localItunesProxyPlugin() {
  const attach = (middlewares) => {
    middlewares.use('/api/itunes', async (req, res) => {
      const urlObj = new URL(req.url || '/', 'http://localhost');
      const query = Object.fromEntries(urlObj.searchParams.entries());
      const compatRes = {
        statusCode: 200,
        setHeader(k, v) { res.setHeader(k, v); },
        status(code) { this.statusCode = code; res.statusCode = code; return this; },
        json(obj) {
          if (!res.headersSent) res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(obj));
        },
        end(chunk) { res.end(chunk); }
      };
      await itunesHandler({ method: req.method, query }, compatRes);
    });
  };
  return {
    name: 'local-itunes-proxy',
    configureServer(server) { attach(server.middlewares); },
    configurePreviewServer(server) { attach(server.middlewares); }
  };
}

export default defineConfig({
  plugins: [react(), localItunesProxyPlugin()]
});
