import type {
  DictionaryItem,
  Difficulty,
  MovieActiveState,
  MovieGuessSettings,
  MovieTeam,
} from '@shared/types';

export interface PickedMovie {
  movie: DictionaryItem;
  usedFallbackMode: boolean;
}

export type RelayStepRole = 'first' | 'relay' | 'final';

export type TeamSetupInput = string | { teamName: string; memberCount?: number };

export function clampMemberCount(value: unknown, fallback = 4): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? Math.round(value) : fallback;
  return Math.max(2, Math.min(20, n));
}

export function getTeamMemberCount(team: Pick<MovieTeam, 'memberCount'> | undefined, fallback = 4): number {
  return clampMemberCount(team?.memberCount, fallback);
}

/**
 * Rol de la persona k (1-indexed) dentro de un equipo de totalMembers integrantes:
 * - k = 1 -> 'first' (piensa y actúa X s)
 * - 1 < k < N -> 'relay' (relevo intermedio Y s)
 * - k = N -> 'final' (última persona adivina Z s)
 */
export function getRelayStepRole(step: number, totalMembers: number): RelayStepRole {
  const safeTotal = clampMemberCount(totalMembers);
  const safeStep = Math.max(1, Math.min(safeTotal, Math.round(step)));
  if (safeStep <= 1) return 'first';
  if (safeStep >= safeTotal) return 'final';
  return 'relay';
}

export function getRelayStepDurationSec(
  step: number,
  totalMembers: number,
  timings: Pick<MovieGuessSettings, 'firstActorSec' | 'relayActorSec' | 'finalGuessSec'>,
): number {
  const role = getRelayStepRole(step, totalMembers);
  if (role === 'first') return timings.firstActorSec;
  if (role === 'final') return timings.finalGuessSec;
  return timings.relayActorSec;
}

export function createInitialMovieRound(
  teamInputs: TeamSetupInput[],
  attemptsPerTeam: number,
  defaultDifficulty: Difficulty,
  defaultTeamSize = 4,
): MovieActiveState {
  const teams: MovieTeam[] = teamInputs.map((entry, idx) => {
    const rawName = typeof entry === 'string' ? entry : entry.teamName;
    const rawCount = typeof entry === 'string' ? defaultTeamSize : entry.memberCount;
    return {
      id: `team-${idx + 1}`,
      teamName: rawName.trim() || `Equipo ${idx + 1}`,
      score: 0,
      memberCount: clampMemberCount(rawCount, defaultTeamSize),
    };
  });

  return {
    status: 'TURN_SETUP',
    teams,
    attemptsPerTeam,
    currentTeamIdx: 0,
    currentAttempt: 1,
    usedMovieIds: [],
    currentMovieId: null,
    currentDifficulty: defaultDifficulty,
    relayStep: 1,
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
      relayStep: 1,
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
      relayStep: 1,
    };
  }

  return {
    ...state,
    teams,
    status: 'ROUND_COMPLETE',
    currentMovieId: null,
    relayStep: 1,
  };
}

/**
 * Tras Cmd+R (o al leer un active_state previo al feature de relevos):
 * - Nunca restaurar en REVEALED para evitar filtraciones en el proyector.
 * - Garantiza memberCount (default 4) en todos los equipos y relayStep válido.
 */
export function sanitizeRestoredMovieState(state: MovieActiveState, defaultTeamSize = 4): MovieActiveState {
  const teams = state.teams.map((t) => ({
    ...t,
    memberCount: clampMemberCount(t.memberCount, defaultTeamSize),
  }));
  const activeTeam = teams[state.currentTeamIdx] ?? teams[0];
  const maxStep = getTeamMemberCount(activeTeam, defaultTeamSize);
  const rawStep = typeof state.relayStep === 'number' && Number.isFinite(state.relayStep) ? state.relayStep : 1;
  const relayStep = Math.max(1, Math.min(maxStep, Math.round(rawStep)));

  return {
    ...state,
    teams,
    relayStep,
    status: state.status === 'REVEALED' ? 'HIDDEN' : state.status,
  };
}
