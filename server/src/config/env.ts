import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface AuthConfig {
  user: string;
  password: string;
  jwtSecret: string;
  jwtTtlHours: number;
}

export interface RuntimeConfig {
  host: string;
  port: number;
  dataDir: string;
  auth: AuthConfig | null;
}

/**
 * Carga un archivo .env opcional (formato KEY=VALUE) sin sobreescribir
 * variables ya presentes en process.env (prioridad: entorno > .env > defaults).
 */
export function loadDotEnvFile(envFilePath: string, targetEnv: NodeJS.ProcessEnv = process.env): void {
  if (!fs.existsSync(envFilePath)) return;
  const raw = fs.readFileSync(envFilePath, 'utf8');
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;
    const key = line.slice(0, eqIndex).trim();
    if (!key || targetEnv[key] !== undefined) continue;
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    targetEnv[key] = value;
  }
}

export function loadRuntimeConfig(
  rootDir: string,
  env: NodeJS.ProcessEnv = process.env,
): RuntimeConfig {
  loadDotEnvFile(path.join(rootDir, '.env'), env);

  const host = env.HOST?.trim() || '127.0.0.1';
  const parsedPort = Number(env.PORT ?? 4027);
  const port = Number.isInteger(parsedPort) && parsedPort > 0 && parsedPort <= 65535 ? parsedPort : 4027;

  const rawDataDir = env.DATA_DIR?.trim();
  const dataDir = rawDataDir
    ? path.resolve(rootDir, rawDataDir)
    : path.join(rootDir, 'server', 'data');

  const rawPassword = env.ACCESS_PASSWORD?.trim();
  let auth: AuthConfig | null = null;
  if (rawPassword) {
    const user = env.ACCESS_USER?.trim() || 'familia';
    const rawTtl = Number(env.JWT_TTL_HOURS ?? 168);
    const jwtTtlHours = Number.isInteger(rawTtl) && rawTtl >= 1 && rawTtl <= 8760 ? rawTtl : 168;
    const rawSecret = env.JWT_SECRET?.trim();
    // Si JWT_SECRET no se pasó explícitamente, derivamos uno estable para no romper sesiones en reinicios
    const jwtSecret =
      rawSecret ||
      crypto.createHash('sha256').update(`juegos-2027-jwt:${user}:${rawPassword}`).digest('hex');

    auth = {
      user,
      password: rawPassword,
      jwtSecret,
      jwtTtlHours,
    };
  }

  return { host, port, dataDir, auth };
}
