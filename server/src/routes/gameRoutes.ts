import crypto from 'node:crypto';
import { Router } from 'express';
import type {
  BingoActiveState,
  MovieActiveState,
  WordGuessScoreEntry,
} from '../../../shared/types.js';
import { DAY_MS, type JsonStore } from '../storage/jsonStore.js';
import { cleanDisplayText, isDifficulty } from '../utils/normalize.js';

export interface GameRoutesOptions {
  store: JsonStore;
  now?: () => number;
}

function isValidMovieState(input: unknown): input is MovieActiveState {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const s = input as Record<string, unknown>;
  if (!Array.isArray(s.teams) || s.teams.length < 2 || s.teams.length > 10) return false;
  for (const t of s.teams) {
    if (!t || typeof t !== 'object') return false;
    const team = t as Record<string, unknown>;
    if (
      typeof team.id !== 'string' ||
      typeof team.teamName !== 'string' ||
      typeof team.score !== 'number' ||
      !Number.isInteger(team.score) ||
      team.score < 0
    ) {
      return false;
    }
    if (
      team.memberCount !== undefined &&
      (typeof team.memberCount !== 'number' ||
        !Number.isInteger(team.memberCount) ||
        team.memberCount < 2 ||
        team.memberCount > 20)
    ) {
      return false;
    }
  }
  if (typeof s.attemptsPerTeam !== 'number' || !Number.isInteger(s.attemptsPerTeam) || s.attemptsPerTeam < 1 || s.attemptsPerTeam > 10) {
    return false;
  }
  if (!Array.isArray(s.usedMovieIds) || !isDifficulty(s.currentDifficulty)) return false;
  return typeof s.status === 'string';
}

function isValidBingoState(input: unknown): input is BingoActiveState {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return false;
  const s = input as Record<string, unknown>;
  return (
    typeof s.status === 'string' &&
    typeof s.maxNumber === 'number' &&
    Number.isInteger(s.maxNumber) &&
    s.maxNumber >= 10 &&
    s.maxNumber <= 100 &&
    Array.isArray(s.deckOrder) &&
    Array.isArray(s.drawnNumbers)
  );
}

export function createGameRoutes({ store, now = () => Date.now() }: GameRoutesOptions): Router {
  const router = Router();

  router.get('/scores', (_req, res) => {
    const scores = store.get('scores');
    scores.wordGuess.sort((a, b) => b.score - a.score || b.recordedAt - a.recordedAt);
    scores.movieGuess.sort((a, b) => b.score - a.score || b.recordedAt - a.recordedAt);
    res.json(scores);
  });

  router.post('/scores/word-guess', async (req, res, next) => {
    try {
      const { playerName, difficulty, score } = req.body ?? {};
      const cleanName = typeof playerName === 'string' ? cleanDisplayText(playerName) : '';
      if (!cleanName || cleanName.length > 60) {
        res.status(400).json({
          error: { code: 'INVALID_PLAYER', message: 'El nombre del jugador es obligatorio (máx. 60 caracteres).' },
        });
        return;
      }
      if (!isDifficulty(difficulty)) {
        res.status(400).json({
          error: { code: 'INVALID_DIFFICULTY', message: 'Dificultad inválida.' },
        });
        return;
      }
      if (typeof score !== 'number' || !Number.isInteger(score) || score < 0) {
        res.status(400).json({
          error: { code: 'INVALID_SCORE', message: 'El puntaje debe ser un entero mayor o igual a 0.' },
        });
        return;
      }

      const entry: WordGuessScoreEntry = {
        id: crypto.randomUUID(),
        playerName: cleanName,
        difficulty,
        score,
        recordedAt: now(),
      };

      await store.save('scores', (current) => {
        current.wordGuess.push(entry);
        return current;
      });

      res.status(201).json(entry);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/scores/:game', async (req, res, next) => {
    try {
      const { game } = req.params;
      if (game !== 'word-guess' && game !== 'movie-guess') {
        res.status(400).json({
          error: { code: 'INVALID_GAME', message: 'Juego inválido. Usa word-guess o movie-guess.' },
        });
        return;
      }

      await store.save('scores', (current) => {
        if (game === 'word-guess') {
          current.wordGuess = [];
        } else {
          current.movieGuess = [];
        }
        return current;
      });

      if (game === 'movie-guess') {
        const active = store.get('active_state');
        if (active.movieGuess) {
          await store.save('active_state', (current) => {
            if (current.movieGuess) {
              current.movieGuess.teams = current.movieGuess.teams.map((t) => ({ ...t, score: 0 }));
            }
            return current;
          });
        }
      }

      res.json({ cleared: game });
    } catch (err) {
      next(err);
    }
  });

  router.get('/history/word-guess', (_req, res) => {
    const cutoff = now() - DAY_MS;
    const items = store.get('history').wordGuess.filter((entry) => entry.usedAt >= cutoff);
    res.json({ items });
  });

  router.post('/history/word-guess/mark', async (req, res, next) => {
    try {
      const { itemIds } = req.body ?? {};
      if (!Array.isArray(itemIds) || !itemIds.every((id) => typeof id === 'string' && id.trim().length > 0)) {
        res.status(400).json({
          error: { code: 'INVALID_ITEM_IDS', message: 'itemIds debe ser un arreglo de cadenas no vacías.' },
        });
        return;
      }

      const timestamp = now();
      const cutoff = timestamp - DAY_MS;
      const uniqueIds = [...new Set(itemIds)];

      await store.save('history', (current) => {
        const map = new Map<string, number>();
        for (const entry of current.wordGuess) {
          if (entry.usedAt >= cutoff) {
            map.set(entry.itemId, entry.usedAt);
          }
        }
        for (const id of uniqueIds) {
          map.set(id, timestamp);
        }
        current.wordGuess = Array.from(map.entries()).map(([itemId, usedAt]) => ({ itemId, usedAt }));
        return current;
      });

      res.json({ marked: uniqueIds.length });
    } catch (err) {
      next(err);
    }
  });

  router.delete('/history/word-guess', async (_req, res, next) => {
    try {
      await store.save('history', (current) => {
        current.wordGuess = [];
        return current;
      });
      res.json({ cleared: true });
    } catch (err) {
      next(err);
    }
  });

  // Estado activo de partidas (Fase 2: movie-guess; Fase 3: bingo)
  router.get('/active-state', (_req, res) => {
    res.json(store.get('active_state'));
  });

  router.put('/active-state/:game', async (req, res, next) => {
    try {
      const { game } = req.params;
      if (game !== 'movie-guess' && game !== 'bingo') {
        res.status(400).json({
          error: { code: 'INVALID_GAME', message: 'Juego inválido. Usa movie-guess o bingo.' },
        });
        return;
      }

      if (game === 'movie-guess') {
        const body = req.body ?? {};
        const statePayload = body.state !== undefined ? body.state : body;
        const syncScores = Boolean(body.syncScores);

        if (!isValidMovieState(statePayload)) {
          res.status(400).json({
            error: { code: 'INVALID_MOVIE_STATE', message: 'Estado de Adivina la película inválido.' },
          });
          return;
        }

        const updated = await store.save('active_state', (current) => {
          current.movieGuess = statePayload;
          return current;
        });

        if (syncScores) {
          const ts = now();
          await store.save('scores', (current) => {
            current.movieGuess = statePayload.teams.map((t) => ({
              id: t.id,
              teamName: cleanDisplayText(t.teamName) || 'Equipo',
              score: t.score,
              recordedAt: ts,
            }));
            return current;
          });
        }

        res.json(updated.movieGuess);
        return;
      }

      const body = req.body ?? {};
      const statePayload = body.state !== undefined ? body.state : body;
      if (!isValidBingoState(statePayload)) {
        res.status(400).json({
          error: { code: 'INVALID_BINGO_STATE', message: 'Estado de Bingo inválido.' },
        });
        return;
      }

      const updated = await store.save('active_state', (current) => {
        current.bingo = statePayload;
        return current;
      });
      res.json(updated.bingo);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/active-state/:game', async (req, res, next) => {
    try {
      const { game } = req.params;
      if (game !== 'movie-guess' && game !== 'bingo') {
        res.status(400).json({
          error: { code: 'INVALID_GAME', message: 'Juego inválido. Usa movie-guess o bingo.' },
        });
        return;
      }

      await store.save('active_state', (current) => {
        if (game === 'movie-guess') {
          current.movieGuess = null;
        } else {
          current.bingo = null;
        }
        return current;
      });

      res.json({ cleared: game });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
