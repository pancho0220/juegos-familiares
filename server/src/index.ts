import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { HealthStatus } from '../../shared/types.js';
import { createApp } from './app.js';
import { loadRuntimeConfig } from './config/env.js';
import { JsonStore } from './storage/jsonStore.js';

const BINGO_AUDIO_EXPECTED = 100;
const BINGO_AUDIO_MIN_BYTES = 2048;

function resolveProjectRoot(): string {
  let dir = path.dirname(fileURLToPath(import.meta.url));
  for (let i = 0; i < 6; i += 1) {
    if (fs.existsSync(path.join(dir, 'server', 'defaults'))) {
      return dir;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  throw new Error('No se encontró la raíz del proyecto (directorio server/defaults).');
}

function scanBingoAudioOnce(audioDir: string): NonNullable<HealthStatus['bingoAudio']> {
  let present = 0;
  for (let n = 1; n <= BINGO_AUDIO_EXPECTED; n += 1) {
    const filePath = path.join(audioDir, `${String(n).padStart(3, '0')}.mp3`);
    try {
      const stat = fs.statSync(filePath);
      if (stat.isFile() && stat.size > BINGO_AUDIO_MIN_BYTES) {
        present += 1;
      }
    } catch {
      // missing file
    }
  }
  return {
    present,
    expected: BINGO_AUDIO_EXPECTED,
    minBytes: BINGO_AUDIO_MIN_BYTES,
  };
}

async function main(): Promise<void> {
  const rootDir = resolveProjectRoot();
  const config = loadRuntimeConfig(rootDir);
  const dataDir = config.dataDir;
  const defaultsDir = path.join(rootDir, 'server', 'defaults');
  const audioDir = path.join(rootDir, 'server', 'assets', 'audio', 'bingo');
  const clientDistDir = path.join(rootDir, 'client', 'dist');

  const store = new JsonStore({ dataDir, defaultsDir });
  await store.init();

  const bingoAudioStatus = scanBingoAudioOnce(audioDir);
  if (bingoAudioStatus.present < bingoAudioStatus.expected) {
    console.warn(
      `[Server] Advertencia: audios de Bingo incompletos (${bingoAudioStatus.present}/${bingoAudioStatus.expected}). Ejecuta: npm run generate:bingo-audio`,
    );
  }

  const app = createApp({
    store,
    audioDir,
    clientDistDir,
    bingoAudioStatus,
    auth: config.auth,
  });

  const server = app.listen(config.port, config.host, () => {
    const counts = store.getDictionaryCounts();
    const authLabel = config.auth
      ? `ACTIVA JWT (usuario: ${config.auth.user}, vigencia: ${config.auth.jwtTtlHours} h)`
      : 'DESACTIVADA (modo local)';
    console.log(`[Server] Juegos de Fin de Año 2027 listo en http://${config.host}:${config.port}`);
    console.log(`[Server] Datos: ${dataDir} | Sesión: ${authLabel}`);
    console.log(
      `[Server] General: Niño=${counts.general.nino}, Adulto=${counts.general.adulto} | Familiar: Niño=${counts.family.nino}, Adulto=${counts.family.adulto} | Películas: Niño=${counts.movies.nino}, Adulto=${counts.movies.adulto} | Audios Bingo: ${bingoAudioStatus.present}/${bingoAudioStatus.expected}`,
    );
  });

  const shutdown = (signal: string) => {
    console.log(`[Server] Señal ${signal} recibida; cerrando servidor...`);
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 5000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  server.on('error', (err: NodeJS.ErrnoException) => {
    if (err.code === 'EADDRINUSE') {
      console.error(`[Server] Error: el puerto ${config.port} ya está en uso.`);
      console.error(`[Server] Libéralo con: lsof -ti :${config.port} | xargs kill -9  o usa PORT=4028 npm start`);
      process.exit(1);
    }
    console.error('[Server] Error fatal al iniciar:', err);
    process.exit(1);
  });
}

main().catch((err) => {
  console.error('[Server] Error al inicializar:', err);
  process.exit(1);
});
