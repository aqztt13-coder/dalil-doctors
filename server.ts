import 'dotenv/config';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import { ServerDirectoryStore } from './server/adminStore.ts';
import { createApiApp } from './server/app.ts';

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const distDir = path.resolve(process.cwd(), 'dist');
  const distIndex = path.join(distDir, 'index.html');
  const isDevMode =
    process.env.APP_DEV === '1' ||
    process.env.npm_lifecycle_event === 'dev' ||
    (process.env.NODE_ENV !== 'production' && !fs.existsSync(distIndex));

  const store = new ServerDirectoryStore();
  const { app } = createApiApp({ store });

  if (isDevMode) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir, { index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(distIndex);
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Basra Medical Directory server listening on http://0.0.0.0:${PORT} (${isDevMode ? 'dev' : 'prod'})`
    );
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
