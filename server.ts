import 'dotenv/config';
import path from 'node:path';
import express from 'express';
import { createServer as createViteServer } from 'vite';
import authRoutes from './src/server/routes/auth.ts';
import loanRoutes from './src/server/routes/loans.ts';
import documentRoutes from './src/server/routes/documents.ts';
import adminAuditorRoutes from './src/server/routes/admin_auditor.ts';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use(express.json({ limit: '4mb' }));
  app.use(express.urlencoded({ extended: true, limit: '4mb' }));

  // Lightweight health endpoint (no eager DB startup probes)
  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'TrustLend', timestamp: new Date().toISOString() });
  });

  // Mount modular REST APIs
  app.use('/api/auth', authRoutes);
  app.use('/api', loanRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/admin', adminAuditorRoutes);

  // Unknown API route handler
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler (sanitized JSON, never leaks stack traces)
  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled Express error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'An unexpected server error occurred. Please try again.' });
    }
  });

  const isProd = process.env['NODE_ENV'] === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env['PORT'] || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`TrustLend server listening on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start TrustLend server:', err);
  process.exit(1);
});
