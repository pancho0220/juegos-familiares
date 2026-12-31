import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { JsonStore, SEVEN_DAYS_MS } from '../src/storage/jsonStore.js';

describe('JsonStore', () => {
  let tmpDir: string;
  let dataDir: string;
  let defaultsDir: string;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'juegos-store-'));
    dataDir = path.join(tmpDir, 'data');
    defaultsDir = path.join(tmpDir, 'defaults');
    await fs.mkdir(defaultsDir, { recursive: true });
    await fs.writeFile(
      path.join(defaultsDir, 'dictionaries.json'),
      JSON.stringify({
        schemaVersion: 1,
        general: [{ id: 'g1', text: 'Piñata', difficulty: 'nino' }],
        family: [{ id: 'f1', text: 'Cena familiar', difficulty: 'nino' }],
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
    await fs.writeFile(path.join(defaultsDir, 'history.json'), JSON.stringify({ schemaVersion: 1, wordGuess: [] }));
    await fs.writeFile(
      path.join(defaultsDir, 'scores.json'),
      JSON.stringify({ schemaVersion: 1, wordGuess: [], movieGuess: [] }),
    );
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('inicializa archivos desde defaults y realiza escrituras atómicas concurrentes', async () => {
    const store = new JsonStore({ dataDir, defaultsDir });
    await store.init();

    await Promise.all([
      store.save('scores', (s) => {
        s.wordGuess.push({ id: '1', playerName: 'Ana', difficulty: 'nino', score: 8, recordedAt: 1000 });
        return s;
      }),
      store.save('scores', (s) => {
        s.wordGuess.push({ id: '2', playerName: 'Beto', difficulty: 'adulto', score: 5, recordedAt: 2000 });
        return s;
      }),
    ]);

    const loaded = store.get('scores');
    expect(loaded.wordGuess).toHaveLength(2);
    const onDisk = JSON.parse(await fs.readFile(path.join(dataDir, 'scores.json'), 'utf8'));
    expect(onDisk.wordGuess).toHaveLength(2);
  });

  it('recupera automáticamente un JSON corrupto moviéndolo a .bak', async () => {
    await fs.mkdir(dataDir, { recursive: true });
    await fs.writeFile(path.join(dataDir, 'settings.json'), '{corrupto!!!');

    const store = new JsonStore({ dataDir, defaultsDir, now: () => 1767225600000 });
    await store.init();

    expect(store.get('settings').wordGuess.countdownSec).toBe(5);
    expect(store.getRecoveryWarnings()).toHaveLength(1);
    const files = await fs.readdir(dataDir);
    expect(files.some((f) => f.includes('settings.json.corrupt.'))).toBe(true);
  });

  it('migra dificultades antiguas (facil -> nino; medio/dificil -> adulto) al arrancar', async () => {
    await fs.mkdir(dataDir, { recursive: true });
    await fs.writeFile(
      path.join(dataDir, 'dictionaries.json'),
      JSON.stringify({
        schemaVersion: 1,
        general: [
          { id: '1', text: 'Perro', difficulty: 'facil' },
          { id: '2', text: 'Pozole', difficulty: 'medio' },
          { id: '3', text: 'Paradoja', difficulty: 'dificil' },
        ],
        family: [],
        movies: [],
      }),
    );

    const store = new JsonStore({ dataDir, defaultsDir });
    await store.init();

    const general = store.get('dictionaries').general;
    expect(general.map((i) => i.difficulty)).toEqual(['nino', 'adulto', 'adulto']);
  });

  it('purga puntajes > 7 días en wordGuess y movieGuess cruzando medianoche 2026 -> 2027', async () => {
    await fs.mkdir(dataDir, { recursive: true });
    const jan1Midnight = Date.UTC(2027, 0, 1, 0, 5, 0);
    const oldTs = jan1Midnight - SEVEN_DAYS_MS - 1000;
    const recentTs = Date.UTC(2026, 11, 31, 23, 55, 0);

    await fs.writeFile(
      path.join(dataDir, 'scores.json'),
      JSON.stringify({
        schemaVersion: 1,
        wordGuess: [
          { id: 'old-wg', playerName: 'Viejo', difficulty: 'nino', score: 3, recordedAt: oldTs },
          { id: 'new-wg', playerName: 'Nuevo', difficulty: 'nino', score: 9, recordedAt: recentTs },
        ],
        movieGuess: [
          { id: 'old-mg', teamName: 'Equipo Viejo', score: 2, recordedAt: oldTs },
          { id: 'new-mg', teamName: 'Equipo Nuevo', score: 4, recordedAt: recentTs },
        ],
      }),
    );

    const store = new JsonStore({ dataDir, defaultsDir, now: () => jan1Midnight });
    await store.init();

    const scores = store.get('scores');
    expect(scores.wordGuess.map((x) => x.id)).toEqual(['new-wg']);
    expect(scores.movieGuess.map((x) => x.id)).toEqual(['new-mg']);
  });

  it('aísla errores en la cola de escritura y mantiene memoria sincronizada', async () => {
    const store = new JsonStore({ dataDir, defaultsDir });
    await store.init();

    await expect(
      store.save('settings', () => {
        throw new Error('fallo simulado');
      }),
    ).rejects.toThrow('fallo simulado');

    const updated = await store.save('settings', (s) => {
      s.wordGuess.countdownSec = 7;
      return s;
    });
    expect(updated.wordGuess.countdownSec).toBe(7);
  });

  it('rellena pools vacíos desde defaults al pasar de fase sin borrar frases familiares', async () => {
    await fs.mkdir(dataDir, { recursive: true });
    await fs.writeFile(
      path.join(dataDir, 'dictionaries.json'),
      JSON.stringify({
        schemaVersion: 1,
        general: [{ id: 'g1', text: 'Piñata', difficulty: 'nino' }],
        family: [{ id: 'f-custom', text: 'Chiste de la abuela', difficulty: 'nino' }],
        movies: [],
      }),
    );
    await fs.writeFile(
      path.join(defaultsDir, 'dictionaries.json'),
      JSON.stringify({
        schemaVersion: 1,
        general: [{ id: 'g1', text: 'Piñata', difficulty: 'nino' }],
        family: [{ id: 'f1', text: 'Default', difficulty: 'nino' }],
        movies: [{ id: 'm1', text: 'Coco', difficulty: 'nino' }],
      }),
    );

    const store = new JsonStore({ dataDir, defaultsDir });
    await store.init();

    const dicts = store.get('dictionaries');
    expect(dicts.family.map((i) => i.text)).toEqual(['Chiste de la abuela']);
    expect(dicts.movies.map((i) => i.text)).toEqual(['Coco']);
  });
});
