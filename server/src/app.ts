import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import type { HealthStatus } from '../../shared/types.js';
import { parseCookies, signJwt, timingSafeTextEqual, verifyJwt, type JwtPayload } from './auth/jwt.js';
import type { AuthConfig } from './config/env.js';
import type { JsonStore } from './storage/jsonStore.js';
import { createContentRoutes } from './routes/contentRoutes.js';
import { createGameRoutes } from './routes/gameRoutes.js';

export const SESSION_COOKIE_NAME = 'juegos_session';

export interface CreateAppOptions {
  store: JsonStore;
  audioDir: string;
  clientDistDir: string;
  bingoAudioStatus?: HealthStatus['bingoAudio'];
  auth?: AuthConfig | null;
  now?: () => number;
}

function extractJwtFromRequest(req: Request): string | null {
  const cookies = parseCookies(req.headers.cookie);
  if (cookies[SESSION_COOKIE_NAME]) {
    return cookies[SESSION_COOKIE_NAME];
  }
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token) return token;
  }
  return null;
}

function resolveSessionPayload(req: Request, auth: AuthConfig, nowMs: () => number): JwtPayload | null {
  const token = extractJwtFromRequest(req);
  if (!token) return null;
  return verifyJwt(token, auth.jwtSecret, Math.floor(nowMs() / 1000));
}

export function createApp({
  store,
  audioDir,
  clientDistDir,
  bingoAudioStatus,
  auth,
  now = () => Date.now(),
}: CreateAppOptions): Express {
  const app = express();
  app.set('trust proxy', 1);

  // Sonda ligera abierta para Cloud Run / balanceadores
  app.get('/healthz', (_req, res) => {
    res.status(200).json({ ok: true });
  });

  app.use(express.json({ limit: '1mb' }));

  // Endpoints públicos de sesión JWT
  app.get('/api/auth/status', (req, res) => {
    if (!auth) {
      res.json({ authEnabled: false, authenticated: true });
      return;
    }
    const payload = resolveSessionPayload(req, auth, now);
    if (!payload) {
      res.json({ authEnabled: true, authenticated: false });
      return;
    }
    res.json({
      authEnabled: true,
      authenticated: true,
      user: payload.sub,
      expiresAt: payload.exp * 1000,
    });
  });

  app.post('/api/auth/login', (req, res) => {
    if (!auth) {
      res.json({ ok: true, authEnabled: false });
      return;
    }
    const rawUser = typeof req.body?.user === 'string' ? req.body.user.trim() : '';
    const rawPass = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!timingSafeTextEqual(rawUser, auth.user) || !timingSafeTextEqual(rawPass, auth.password)) {
      res.status(401).json({
        error: {
          code: 'INVALID_CREDENTIALS',
          message: 'Usuario o contraseña incorrectos.',
        },
      });
      return;
    }

    const ttlSec = auth.jwtTtlHours * 3600;
    const { token, payload } = signJwt({
      sub: auth.user,
      ttlSec,
      secret: auth.jwtSecret,
      nowSec: Math.floor(now() / 1000),
    });

    const isHttps = req.secure || req.headers['x-forwarded-proto'] === 'https';
    const cookieParts = [
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
      'HttpOnly',
      'SameSite=Lax',
      'Path=/',
      `Max-Age=${ttlSec}`,
    ];
    if (isHttps) {
      cookieParts.push('Secure');
    }
    res.setHeader('Set-Cookie', cookieParts.join('; '));
    res.json({
      ok: true,
      user: payload.sub,
      expiresAt: payload.exp * 1000,
    });
  });

  // Guard JWT para toda la API de negocio y los audios (cuando auth está habilitado)
  const requireJwt = (req: Request, res: Response, next: NextFunction): void => {
    if (!auth) {
      next();
      return;
    }
    const payload = resolveSessionPayload(req, auth, now);
    if (!payload) {
      res.status(401).json({
        error: {
          code: 'UNAUTHORIZED',
          message: 'Inicia sesión para continuar.',
        },
      });
      return;
    }
    next();
  };

  app.use('/api', requireJwt, createContentRoutes({ store, bingoAudioStatus }));
  app.use('/api', requireJwt, createGameRoutes({ store, now }));

  // 404 explícito para cualquier ruta /api/* inexistente (nunca devolver HTML)
  app.use('/api', (_req, res) => {
    res.status(404).json({
      error: {
        code: 'API_NOT_FOUND',
        message: 'Ruta de API no encontrada.',
      },
    });
  });

  // Archivos de audio locales con soporte nativo Range/206 + protección JWT si está activa
  if (fs.existsSync(audioDir)) {
    app.use('/audio/bingo', requireJwt, express.static(audioDir, { acceptRanges: true, maxAge: '1h' }));
  }
  app.use('/audio', requireJwt, (_req, res) => {
    res.status(404).json({
      error: {
        code: 'AUDIO_NOT_FOUND',
        message: 'Archivo de audio no encontrado.',
      },
    });
  });

  // Frontend compilado + fallback SPA (la app carga la pantalla de acceso 2027 si authEnabled && !authenticated)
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
