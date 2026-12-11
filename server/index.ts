import './env';
import express from 'express';
import cookieParser from 'cookie-parser';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { api } from './api';

const PORT = Number(process.env.PORT ?? 3000);
const isProd = process.env.NODE_ENV === 'production';

const app = express();
app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));
app.use(cookieParser());

app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, mode: isProd ? 'production' : 'development' });
});

app.use('/api', api);

app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  if (res.headersSent) return;
  res.status(500).json({ error: 'Something went wrong on the server. Try again.' });
});

async function start() {
  if (isProd) {
    const dist = join(process.cwd(), 'dist');
    if (!existsSync(dist)) {
      console.error('dist/ is missing. Run "npm run build" first.');
      process.exit(1);
    }
    app.use(express.static(dist, { maxAge: '1h', index: false }));
    app.get('*', (_req, res) => {
      res.sendFile(join(dist, 'index.html'));
    });
  } else {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true, hmr: { server: undefined }, host: '0.0.0.0' },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`KICKION running on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'})`);
  });
}

start().catch((error) => {
  console.error(error);
  process.exit(1);
});
