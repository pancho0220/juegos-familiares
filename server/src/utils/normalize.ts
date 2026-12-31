import type { Difficulty, DictionaryPool, GameSlug, SettingsFile, SettingsPatch } from '../../../shared/types.js';

export const VALID_DIFFICULTIES: readonly Difficulty[] = ['nino', 'adulto'] as const;
export const VALID_POOLS: readonly DictionaryPool[] = ['general', 'family', 'movies'] as const;
export const VALID_GAMES: readonly GameSlug[] = ['word-guess', 'movie-guess', 'bingo'] as const;

export function normalizeText(input: string): string {
  return input
    .trim()
    .replace(/\s+/g, ' ')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function cleanDisplayText(input: string): string {
  return input.trim().replace(/\s+/g, ' ');
}

export function isDifficulty(value: unknown): value is Difficulty {
  return typeof value === 'string' && (VALID_DIFFICULTIES as readonly string[]).includes(value);
}

/** Migra dificultades antiguas (facil -> nino; medio/dificil -> adulto) */
export function migrateDifficulty(value: unknown, fallback: Difficulty = 'adulto'): Difficulty {
  if (value === 'nino' || value === 'facil') return 'nino';
  if (value === 'adulto' || value === 'medio' || value === 'dificil') return 'adulto';
  return fallback;
}

export function isDictionaryPool(value: unknown): value is DictionaryPool {
  return typeof value === 'string' && (VALID_POOLS as readonly string[]).includes(value);
}

export function isGameSlug(value: unknown): value is GameSlug {
  return typeof value === 'string' && (VALID_GAMES as readonly string[]).includes(value);
}

export function mergeSettingsDefaults(
  defaults: SettingsFile,
  loaded: Partial<SettingsFile> | null | undefined,
): SettingsFile {
  const wgLoaded = loaded?.wordGuess as Partial<SettingsFile['wordGuess']> | undefined;
  const mgLoaded = loaded?.movieGuess as Partial<SettingsFile['movieGuess']> | undefined;

  return {
    schemaVersion: 1,
    wordGuess: {
      ...defaults.wordGuess,
      ...(wgLoaded ?? {}),
      defaultDifficulty: migrateDifficulty(wgLoaded?.defaultDifficulty, defaults.wordGuess.defaultDifficulty),
    },
    movieGuess: {
      ...defaults.movieGuess,
      ...(mgLoaded ?? {}),
      defaultDifficulty: migrateDifficulty(mgLoaded?.defaultDifficulty, defaults.movieGuess.defaultDifficulty),
    },
    bingo: {
      ...defaults.bingo,
      ...(loaded?.bingo ?? {}),
    },
  };
}

function checkIntRange(
  value: unknown,
  min: number,
  max: number,
  field: string,
  errors: string[],
): void {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < min || value > max) {
    errors.push(`${field} debe ser un entero entre ${min} y ${max}`);
  }
}

export function validateSettingsPatch(patch: unknown): { ok: true; value: SettingsPatch } | { ok: false; errors: string[] } {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) {
    return { ok: false, errors: ['El cuerpo debe ser un objeto JSON de configuración'] };
  }

  const raw = patch as Record<string, unknown>;
  const errors: string[] = [];
  const result: SettingsPatch = {};

  if (raw.wordGuess !== undefined) {
    if (!raw.wordGuess || typeof raw.wordGuess !== 'object' || Array.isArray(raw.wordGuess)) {
      errors.push('wordGuess debe ser un objeto');
    } else {
      const wg = raw.wordGuess as Record<string, unknown>;
      result.wordGuess = {};
      if (wg.baseDurationSec !== undefined) {
        checkIntRange(wg.baseDurationSec, 15, 300, 'wordGuess.baseDurationSec', errors);
        result.wordGuess.baseDurationSec = wg.baseDurationSec as number;
      }
      if (wg.easyBonusSec !== undefined) {
        checkIntRange(wg.easyBonusSec, 0, 120, 'wordGuess.easyBonusSec', errors);
        result.wordGuess.easyBonusSec = wg.easyBonusSec as number;
      }
      if (wg.countdownSec !== undefined) {
        checkIntRange(wg.countdownSec, 1, 30, 'wordGuess.countdownSec', errors);
        result.wordGuess.countdownSec = wg.countdownSec as number;
      }
      if (wg.debounceMs !== undefined) {
        checkIntRange(wg.debounceMs, 100, 2000, 'wordGuess.debounceMs', errors);
        result.wordGuess.debounceMs = wg.debounceMs as number;
      }
      if (wg.familyRatioPct !== undefined) {
        checkIntRange(wg.familyRatioPct, 0, 100, 'wordGuess.familyRatioPct', errors);
        result.wordGuess.familyRatioPct = wg.familyRatioPct as number;
      }
      if (wg.noRepeat24h !== undefined) {
        if (typeof wg.noRepeat24h !== 'boolean') {
          errors.push('wordGuess.noRepeat24h debe ser booleano');
        } else {
          result.wordGuess.noRepeat24h = wg.noRepeat24h;
        }
      }
      if (wg.defaultDifficulty !== undefined) {
        if (!isDifficulty(wg.defaultDifficulty)) {
          errors.push('wordGuess.defaultDifficulty debe ser nino o adulto');
        } else {
          result.wordGuess.defaultDifficulty = wg.defaultDifficulty;
        }
      }
    }
  }

  if (raw.movieGuess !== undefined) {
    if (!raw.movieGuess || typeof raw.movieGuess !== 'object' || Array.isArray(raw.movieGuess)) {
      errors.push('movieGuess debe ser un objeto');
    } else {
      const mg = raw.movieGuess as Record<string, unknown>;
      result.movieGuess = {};
      if (mg.swapWindowSec !== undefined) {
        checkIntRange(mg.swapWindowSec, 15, 300, 'movieGuess.swapWindowSec', errors);
        result.movieGuess.swapWindowSec = mg.swapWindowSec as number;
      }
      if (mg.defaultAttempts !== undefined) {
        checkIntRange(mg.defaultAttempts, 1, 10, 'movieGuess.defaultAttempts', errors);
        result.movieGuess.defaultAttempts = mg.defaultAttempts as number;
      }
      if (mg.defaultDifficulty !== undefined) {
        if (!isDifficulty(mg.defaultDifficulty)) {
          errors.push('movieGuess.defaultDifficulty debe ser nino o adulto');
        } else {
          result.movieGuess.defaultDifficulty = mg.defaultDifficulty;
        }
      }
      if (mg.firstActorSec !== undefined) {
        checkIntRange(mg.firstActorSec, 5, 120, 'movieGuess.firstActorSec', errors);
        result.movieGuess.firstActorSec = mg.firstActorSec as number;
      }
      if (mg.relayActorSec !== undefined) {
        checkIntRange(mg.relayActorSec, 5, 120, 'movieGuess.relayActorSec', errors);
        result.movieGuess.relayActorSec = mg.relayActorSec as number;
      }
      if (mg.finalGuessSec !== undefined) {
        checkIntRange(mg.finalGuessSec, 5, 120, 'movieGuess.finalGuessSec', errors);
        result.movieGuess.finalGuessSec = mg.finalGuessSec as number;
      }
      if (mg.defaultTeamSize !== undefined) {
        checkIntRange(mg.defaultTeamSize, 2, 20, 'movieGuess.defaultTeamSize', errors);
        result.movieGuess.defaultTeamSize = mg.defaultTeamSize as number;
      }
      if (mg.melodyEnabled !== undefined) {
        if (typeof mg.melodyEnabled !== 'boolean') {
          errors.push('movieGuess.melodyEnabled debe ser booleano');
        } else {
          result.movieGuess.melodyEnabled = mg.melodyEnabled;
        }
      }
    }
  }

  if (raw.bingo !== undefined) {
    if (!raw.bingo || typeof raw.bingo !== 'object' || Array.isArray(raw.bingo)) {
      errors.push('bingo debe ser un objeto');
    } else {
      const bg = raw.bingo as Record<string, unknown>;
      result.bingo = {};
      if (bg.defaultMaxNumber !== undefined) {
        checkIntRange(bg.defaultMaxNumber, 10, 100, 'bingo.defaultMaxNumber', errors);
        result.bingo.defaultMaxNumber = bg.defaultMaxNumber as number;
      }
      if (bg.defaultIntervalSec !== undefined) {
        checkIntRange(bg.defaultIntervalSec, 1, 30, 'bingo.defaultIntervalSec', errors);
        result.bingo.defaultIntervalSec = bg.defaultIntervalSec as number;
      }
    }
  }

  if (errors.length > 0) {
    return { ok: false, errors };
  }
  return { ok: true, value: result };
}
