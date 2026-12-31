import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { HealthStatus } from '../../shared/types.js';
import type { JsonStore } from './storage/jsonStore.js';
import { createContentRoutes } from './routes/contentRoutes.js';
import { createGameRoutes } from './routes/gameRoutes.js';

export interface CreateAppOptions {
  store: JsonStore;
  audioDir: string;
  clientDistDir: string;
  bingoAudioStatus?: HealthStatus['bingoAudio'];
  now?: () => number;
}

export function createApp({
  store,
  audioDir,
  clientDistDir,
  bingoAudioStatus,
  now,
}: CreateAppOptions): Express {
  const app = express();

  app.use(express.json({ limit: '1mb' }));

  app.use('/api', createContentRoutes({ store, bingoAudioStatus }));
  app.use('/api', createGameRoutes({ store, now }));

  // 404 explícito para cualquier ruta /api/* inexistente (nunca devolver HTML)
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'API_NOT_FOUND',
        message: 'Ruta de API no encontrada.',
      },
    });
  });

  // Archivos de audio locales con soporte nativo Range/206 + 404 explícito si falta
  if (fs.existsSync(audioDir)) {
    app.use('/audio/bingo', express.static(audioDir, { acceptRanges: true, maxAge: '1h' }));
  }
  app.use('/audio', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'AUDIO_NOT_FOUND',
        message: 'Archivo de audio no encontrado.',
      },
    });
  });

  // Frontend compilado + fallback SPA (sin wildcard '*' para compatibilidad Express 4/5)
  if (fs.existsSync(clientDistDir)) {
    app.use(express.static(clientDistDir));
    app.use((req, res, next) => {
      if (req.method !== 'GET' || !req.accepts('html')) {
        next();
        return;
      }
      const indexPath = path.join(clientDistDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        next();
      }
    });
  }

  // Manejador global de errores JSON
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const syntaxErr = err as { status?: number; type?: string; message?: string };
    if (syntaxErr?.type === 'entity.parse.failed' || syntaxErr?.status === 400) {
      res.status(400).json({
        error: {
          code: 'INVALID_JSON',
          message: 'El cuerpo JSON está mal formado.',
        },
      });
      return;
    }
    console.error('[Server Error]', err);
    res.status(500).json({
      error: {
        code: 'INTERNAL_ERROR',
        message: 'Ocurrió un error interno en el servidor local.',
      },
    });
  });

  return app;
}
