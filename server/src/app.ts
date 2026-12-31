import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { HealthStatus } from '../../shared/types.js';
import type { BasicAuthConfig } from './config/env.js';
import type { JsonStore } from './storage/jsonStore.js';
import { createContentRoutes } from './routes/contentRoutes.js';
import { createGameRoutes } from './routes/gameRoutes.js';

export interface CreateAppOptions {
  store: JsonStore;
  audioDir: string;
  clientDistDir: string;
  bingoAudioStatus?: HealthStatus['bingoAudio'];
  basicAuth?: BasicAuthConfig | null;
  now?: () => number;
}

function timingSafeTextEqual(a: string, b: string): boolean {
  const hashA = crypto.createHash('sha256').update(a).digest();
  const hashB = crypto.createHash('sha256').update(b).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function createBasicAuthMiddleware(auth: BasicAuthConfig) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const header = req.headers.authorization;
    if (header && header.startsWith('Basic ')) {
      try {
        const decoded = Buffer.from(header.slice(6).trim(), 'base64').toString('utf8');
        const sep = decoded.indexOf(':');
        if (sep >= 0) {
          const user = decoded.slice(0, sep);
          const password = decoded.slice(sep + 1);
          if (timingSafeTextEqual(user, auth.user) && timingSafeTextEqual(password, auth.password)) {
            next();
            return;
          }
        }
      } catch {
        // cabecera mal formada -> responder 401
      }
    }

    res.setHeader('WWW-Authenticate', 'Basic realm="Juegos de Fin de Ano 2027", charset="UTF-8"');
    if (req.path.startsWith('/api')) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Se requiere autenticación básica para acceder.',
        },
      });
      return;
    }
    res.status(401).type('text/plain; charset=utf-8').send('Acceso protegido. Ingresa usuario y contraseña.');
  };
}

export function createApp({
  store,
  audioDir,
  clientDistDir,
  bingoAudioStatus,
  basicAuth,
  now,
}: CreateAppOptions): Express {
  const app = express();
  app.set('trust proxy', 1);

  // Sonda ligera abierta para Cloud Run / balanceadores (sin exponer datos ni diccionarios)
  app.get('/healthz', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  if (basicAuth) {
    app.use(createBasicAuthMiddleware(basicAuth));
  }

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
