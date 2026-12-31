import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { loadRuntimeConfig } from '../src/config/env.js';
import { JsonStore } from '../src/storage/jsonStore.js';

describe('API REST CRUD (Fase 1)', () => {
  let tmpDir: string;
  let store: JsonStore;
  let currentNow: number;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'juegos-api-'));
    const dataDir = path.join(tmpDir, 'data');
    const defaultsDir = path.join(tmpDir, 'defaults');
    await fs.mkdir(defaultsDir, { recursive: true });
    await fs.writeFile(
      path.join(defaultsDir, 'dictionaries.json'),
      JSON.stringify({
        schemaVersion: 1,
        general: [{ id: 'g1', text: 'Piñata', difficulty: 'nino' }],
        family: [],
        movies: [],
      }),
    );
    await fs.writeFile(
      path.join(defaultsDir, 'settings.json'),
      JSON.stringify({
        schemaVersion: 1,
        wordGuess: {
          baseDurationSec: 60,
          easyBonusSec: 20,
          countdownSec: 5,
          debounceMs: 500,
          familyRatioPct: 25,
          noRepeat24h: false,
          defaultDifficulty: 'adulto',
        },
        movieGuess: { swapWindowSec: 60, defaultAttempts: 3, defaultDifficulty: 'adulto' },
        bingo: { defaultMaxNumber: 90, defaultIntervalSec: 4 },
      }),
    );
    currentNow = Date.UTC(2026, 11, 31, 22, 0, 0);
    store = new JsonStore({ dataDir, defaultsDir, now: () => currentNow });
    await store.init();
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('devuelve salud y 404 JSON para rutas /api inexistentes', async () => {
    const app = createApp({
      store,
      audioDir: path.join(tmpDir, 'audio'),
      clientDistDir: path.join(tmpDir, 'dist'),
      now: () => currentNow,
    });

    const health = await request(app).get('/api/health').expect(200);
    expect(health.body.ok).toBe(true);
    expect(health.body.countsByPool.general.nino).toBe(1);

    const notFound = await request(app).get('/api/no-existe').expect(404);
    expect(notFound.body.error.code).toBe('API_NOT_FOUND');
  });

  it('valida rangos (incluyendo countdownSec 1..30) en PUT /api/settings', async () => {
    const app = createApp({
      store,
      audioDir: path.join(tmpDir, 'audio'),
      clientDistDir: path.join(tmpDir, 'dist'),
    });

    await request(app)
      .put('/api/settings')
      .send({ wordGuess: { countdownSec: 0 } })
      .expect(400);

    await request(app)
      .put('/api/settings')
      .send({ wordGuess: { debounceMs: 50 } })
      .expect(400);

    const res = await request(app)
      .put('/api/settings')
      .send({ wordGuess: { countdownSec: 8, familyRatioPct: 40, noRepeat24h: true } })
      .expect(200);

    expect(res.body.wordGuess.countdownSec).toBe(8);
    expect(res.body.wordGuess.familyRatioPct).toBe(40);
    expect(res.body.wordGuess.noRepeat24h).toBe(true);
    expect(res.body.wordGuess.baseDurationSec).toBe(60);
  });

  it('CRUD de diccionarios con deduplicación sin acentos, 409 en PUT y 200 en DELETE', async () => {
    const app = createApp({
      store,
      audioDir: path.join(tmpDir, 'audio'),
      clientDistDir: path.join(tmpDir, 'dist'),
    });

    const add = await request(app)
      .post('/api/dictionaries/family/items')
      .send({
        items: [
          { text: 'Café de olla', difficulty: 'adulto' },
          { text: '  cafe   de olla ', difficulty: 'nino' },
          { text: '   ', difficulty: 'nino' },
          { text: 'Tamales de dulce', difficulty: 'nino' },
        ],
      })
      .expect(201);

    expect(add.body.added).toHaveLength(2);
    expect(add.body.skippedDuplicates).toBe(1);
    expect(add.body.skippedEmpty).toBe(1);

    const firstId = add.body.added[0].id;
    const secondId = add.body.added[1].id;

    await request(app)
      .put(`/api/dictionaries/family/items/${secondId}`)
      .send({ text: 'CAFE DE OLLA' })
      .expect(409);

    const updated = await request(app)
      .put(`/api/dictionaries/family/items/${firstId}`)
      .send({ text: 'Café de la abuela', difficulty: 'nino' })
      .expect(200);
    expect(updated.body.text).toBe('Café de la abuela');

    await request(app).delete(`/api/dictionaries/family/items/${firstId}`).expect(200);
    await request(app).delete(`/api/dictionaries/family/items/${firstId}`).expect(404);
  });

  it('guarda puntajes por turno, limpia marcadores y filtra ventana móvil de 24 h', async () => {
    const app = createApp({
      store,
      audioDir: path.join(tmpDir, 'audio'),
      clientDistDir: path.join(tmpDir, 'dist'),
      now: () => currentNow,
    });

    await request(app)
      .post('/api/scores/word-guess')
      .send({ playerName: 'Mateo', difficulty: 'nino', score: 7 })
      .expect(201);

    const scores = await request(app).get('/api/scores').expect(200);
    expect(scores.body.wordGuess).toHaveLength(1);
    expect(scores.body.wordGuess[0].playerName).toBe('Mateo');

    await request(app).post('/api/history/word-guess/mark').send({ itemIds: ['g1'] }).expect(200);
    const h1 = await request(app).get('/api/history/word-guess').expect(200);
    expect(h1.body.items).toHaveLength(1);

    currentNow += 25 * 3_600_000;
    const h2 = await request(app).get('/api/history/word-guess').expect(200);
    expect(h2.body.items).toHaveLength(0);

    await request(app).delete('/api/scores/word-guess').expect(200);
    const afterClear = await request(app).get('/api/scores').expect(200);
    expect(afterClear.body.wordGuess).toHaveLength(0);
  });

  it('persiste active-state de Adivina la película, sincroniza scores y limpia al borrar', async () => {
    const app = createApp({
      store,
      audioDir: path.join(tmpDir, 'audio'),
      clientDistDir: path.join(tmpDir, 'dist'),
      now: () => currentNow,
    });

    const movieState = {
      status: 'HIDDEN',
      teams: [
        { id: 'team-1', teamName: 'Primos', score: 2 },
        { id: 'team-2', teamName: 'Tíos', score: 1 },
      ],
      attemptsPerTeam: 3,
      currentTeamIdx: 0,
      currentAttempt: 1,
      usedMovieIds: ['m1'],
      currentMovieId: 'm1',
      currentDifficulty: 'nino',
    };

    await request(app)
      .put('/api/active-state/movie-guess')
      .send({ state: movieState, syncScores: true })
      .expect(200);

    const active = await request(app).get('/api/active-state').expect(200);
    expect(active.body.movieGuess.teams[0].score).toBe(2);

    const scores = await request(app).get('/api/scores').expect(200);
    expect(scores.body.movieGuess).toHaveLength(2);
    expect(scores.body.movieGuess[0].teamName).toBe('Primos');
    expect(scores.body.movieGuess[0].recordedAt).toBe(currentNow);

    // DELETE /api/scores/movie-guess limpia scores y reinicia a 0 en ronda activa
    await request(app).delete('/api/scores/movie-guess').expect(200);
    const activeAfterClear = await request(app).get('/api/active-state').expect(200);
    expect(activeAfterClear.body.movieGuess.teams.every((t: { score: number }) => t.score === 0)).toBe(true);

    await request(app).delete('/api/active-state/movie-guess').expect(200);
    const cleared = await request(app).get('/api/active-state').expect(200);
    expect(cleared.body.movieGuess).toBeNull();
  });

  it('persiste y limpia active-state de Bingo y expone bingoAudio en /api/health', async () => {
    const app = createApp({
      store,
      audioDir: path.join(tmpDir, 'audio'),
      clientDistDir: path.join(tmpDir, 'dist'),
      bingoAudioStatus: { present: 100, expected: 100, minBytes: 2048 },
      now: () => currentNow,
    });

    const health = await request(app).get('/api/health').expect(200);
    expect(health.body.bingoAudio).toEqual({ present: 100, expected: 100, minBytes: 2048 });

    const bingoState = {
      status: 'RUNNING',
      maxNumber: 90,
      intervalSec: 4,
      deckOrder: [14, 7, 90],
      drawnNumbers: [14],
      updatedAt: currentNow,
    };

    await request(app).put('/api/active-state/bingo').send({ state: bingoState }).expect(200);
    const active = await request(app).get('/api/active-state').expect(200);
    expect(active.body.bingo.maxNumber).toBe(90);
    expect(active.body.bingo.drawnNumbers).toEqual([14]);

    await request(app).delete('/api/active-state/bingo').expect(200);
    const afterDelete = await request(app).get('/api/active-state').expect(200);
    expect(afterDelete.body.bingo).toBeNull();
  });

  it('sirve MP3s de Bingo con 200, Range 206 Partial Content y 404 JSON si falta', async () => {
    const audioDir = path.join(tmpDir, 'audio');
    await fs.mkdir(audioDir, { recursive: true });
    const fakeMp3 = Buffer.alloc(4096, 0x41);
    await fs.writeFile(path.join(audioDir, '001.mp3'), fakeMp3);

    const app = createApp({
      store,
      audioDir,
      clientDistDir: path.join(tmpDir, 'dist'),
    });

    const fullRes = await request(app).get('/audio/bingo/001.mp3').expect(200);
    expect(fullRes.headers['accept-ranges']).toBe('bytes');

    const partialRes = await request(app)
      .get('/audio/bingo/001.mp3')
      .set('Range', 'bytes=0-99')
      .expect(206);
    expect(partialRes.headers['content-range']).toBe('bytes 0-99/4096');

    const missing = await request(app).get('/audio/bingo/999.mp3').expect(404);
    expect(missing.body.error.code).toBe('AUDIO_NOT_FOUND');
  });

  it('protege rutas con Basic Auth solo cuando está configurado y deja /healthz abierto', async () => {
    const audioDir = path.join(tmpDir, 'audio');
    await fs.mkdir(audioDir, { recursive: true });
    await fs.writeFile(path.join(audioDir, '001.mp3'), Buffer.alloc(4096, 0x42));

    const app = createApp({
      store,
      audioDir,
      clientDistDir: path.join(tmpDir, 'dist'),
      basicAuth: { user: 'familia', password: 'fiesta:2027' },
    });

    // Sonda de Cloud Run siempre accesible sin credenciales
    const healthz = await request(app).get('/healthz').expect(200);
    expect(healthz.body).toEqual({ ok: true });

    // Sin credenciales -> 401 con WWW-Authenticate
    const noAuth = await request(app).get('/api/settings').expect(401);
    expect(noAuth.headers['www-authenticate']).toContain('Basic');
    expect(noAuth.body.error.code).toBe('UNAUTHORIZED');

    await request(app).get('/audio/bingo/001.mp3').expect(401);

    // Contraseña incorrecta -> 401
    await request(app).get('/api/settings').auth('familia', 'incorrecta').expect(401);

    // Credenciales válidas (incluyendo ':' en la contraseña) -> 200
    const okApi = await request(app).get('/api/settings').auth('familia', 'fiesta:2027').expect(200);
    expect(okApi.body.wordGuess.baseDurationSec).toBe(60);

    await request(app).get('/audio/bingo/001.mp3').auth('familia', 'fiesta:2027').expect(200);
  });

  it('loadRuntimeConfig mantiene defaults locales seguros y prioriza entorno sobre .env', async () => {
    const localDefaults = loadRuntimeConfig(tmpDir, {});
    expect(localDefaults.host).toBe('127.0.0.1');
    expect(localDefaults.port).toBe(4027);
    expect(localDefaults.dataDir).toBe(path.join(tmpDir, 'server', 'data'));
    expect(localDefaults.basicAuth).toBeNull();

    await fs.writeFile(
      path.join(tmpDir, '.env'),
      'HOST=0.0.0.0\nPORT=8080\nDATA_DIR=/mnt/data\nACCESS_USER=invitados\nACCESS_PASSWORD="clave-secreta"\n',
    );
    const fromEnvFile = loadRuntimeConfig(tmpDir, {});
    expect(fromEnvFile.host).toBe('0.0.0.0');
    expect(fromEnvFile.port).toBe(8080);
    expect(fromEnvFile.dataDir).toBe('/mnt/data');
    expect(fromEnvFile.basicAuth).toEqual({ user: 'invitados', password: 'clave-secreta' });

    // process.env tiene prioridad sobre .env
    const overridden = loadRuntimeConfig(tmpDir, { HOST: '127.0.0.1', ACCESS_PASSWORD: '' });
    expect(overridden.host).toBe('127.0.0.1');
    expect(overridden.basicAuth).toBeNull();
  });
});
