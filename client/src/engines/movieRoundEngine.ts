import type { DictionaryItem, Difficulty, MovieActiveState, MovieTeam } from '@shared/types';

export interface PickedMovie {
  movie: DictionaryItem;
  usedFallbackMode: boolean;
}

export function createInitialMovieRound(
  teamNames: string[],
  attemptsPerTeam: number,
  defaultDifficulty: Difficulty,
): MovieActiveState {
  const teams: MovieTeam[] = teamNames.map((name, idx) => ({
    id: `team-${idx + 1}`,
    teamName: name.trim() || `Equipo ${idx + 1}`,
    score: 0,
  }));

  return {
    status: 'TURN_SETUP',
    teams,
    attemptsPerTeam,
    currentTeamIdx: 0,
    currentAttempt: 1,
    usedMovieIds: [],
    currentMovieId: null,
    currentDifficulty: defaultDifficulty,
  };
}

/**
 * Selecciona una película que no haya salido en toda la ronda.
 * Si se agotan las películas del modo elegido, respalda automáticamente con el otro modo no usado.
 */
export function pickMovieForTurn(
  movies: DictionaryItem[],
  difficulty: Difficulty,
  usedMovieIds: string[],
  rng: () => number = Math.random,
): PickedMovie | null {
  const used = new Set(usedMovieIds);
  const unusedPreferred = movies.filter((m) => m.difficulty === difficulty && !used.has(m.id));
  if (unusedPreferred.length > 0) {
    const picked = unusedPreferred[Math.floor(rng() * unusedPreferred.length)];
    return { movie: picked, usedFallbackMode: false };
  }

  const unusedOther = movies.filter((m) => m.difficulty !== difficulty && !used.has(m.id));
  if (unusedOther.length > 0) {
    const picked = unusedOther[Math.floor(rng() * unusedOther.length)];
    return { movie: picked, usedFallbackMode: true };
  }

  return null;
}

/**
 * Avanza turno en rotación round-robin por intento:
 * E1-I1 -> E2-I1 -> ... -> EN-I1 -> E1-I2 -> ... -> ROUND_COMPLETE
 */
export function advanceMovieTurn(state: MovieActiveState, awardedPoint: boolean): MovieActiveState {
  const teams = state.teams.map((t, idx) =>
    idx === state.currentTeamIdx && awardedPoint ? { ...t, score: t.score + 1 } : { ...t },
  );

  const nextTeamIdx = state.currentTeamIdx + 1;
  if (nextTeamIdx < teams.length) {
    return {
      ...state,
      teams,
      status: 'TURN_SETUP',
      currentTeamIdx: nextTeamIdx,
      currentMovieId: null,
    };
  }

  const nextAttempt = state.currentAttempt + 1;
  if (nextAttempt <= state.attemptsPerTeam) {
    return {
      ...state,
      teams,
      status: 'TURN_SETUP',
      currentTeamIdx: 0,
      currentAttempt: nextAttempt,
      currentMovieId: null,
    };
  }

  return {
    ...state,
    teams,
    status: 'ROUND_COMPLETE',
    currentMovieId: null,
  };
}

/** Tras Cmd+R, nunca restaurar en REVEALED para evitar filtraciones en el proyector */
export function sanitizeRestoredMovieState(state: MovieActiveState): MovieActiveState {
  if (state.status === 'REVEALED') {
    return { ...state, status: 'HIDDEN' };
  }
  return state;
}
