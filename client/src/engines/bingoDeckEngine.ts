import type { BingoActiveState } from '@shared/types';

export function shuffleBingoDeck(maxNumber: number, rng: () => number = Math.random): number[] {
  const deck = Array.from({ length: maxNumber }, (_, idx) => idx + 1);
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function createInitialBingoState(
  maxNumber: number,
  intervalSec: number,
  rng: () => number = Math.random,
  now: () => number = () => Date.now(),
): BingoActiveState {
  return {
    status: 'RUNNING',
    maxNumber,
    intervalSec,
    deckOrder: shuffleBingoDeck(maxNumber, rng),
    drawnNumbers: [],
    updatedAt: now(),
  };
}

/** Devuelve los próximos 5 números a cantar del mazo barajado para precarga deslizante */
export function getNextFiveBingoNumbers(deckOrder: number[], drawnCount: number): number[] {
  return deckOrder.slice(drawnCount, drawnCount + 5);
}

/** Extrae la siguiente bola del mazo y pasa a FINISHED al alcanzar maxNumber */
export function drawNextBingoBall(
  state: BingoActiveState,
  now: () => number = () => Date.now(),
): { nextState: BingoActiveState; drawnNumber: number | null } {
  const nextIndex = state.drawnNumbers.length;
  if (nextIndex >= state.deckOrder.length) {
    return {
      nextState: { ...state, status: 'FINISHED', updatedAt: now() },
      drawnNumber: null,
    };
  }

  const drawnNumber = state.deckOrder[nextIndex];
  const drawnNumbers = [...state.drawnNumbers, drawnNumber];
  const finished = drawnNumbers.length >= state.deckOrder.length;

  return {
    drawnNumber,
    nextState: {
      ...state,
      drawnNumbers,
      status: finished ? 'FINISHED' : state.status,
      updatedAt: now(),
    },
  };
}

/** Tras Cmd+R, degradar siempre RUNNING -> PAUSED para exigir clic del usuario antes de reproducir audio */
export function sanitizeRestoredBingoState(state: BingoActiveState): BingoActiveState {
  if (state.status === 'RUNNING') {
    return { ...state, status: 'PAUSED' };
  }
  return state;
}
