import { describe, expect, it } from 'vitest';
import type { DictionaryItem } from '@shared/types';
import { createWordDeck } from '../src/engines/wordDeckEngine';
import {
  advanceMovieTurn,
  createInitialMovieRound,
  getRelayStepDurationSec,
  getRelayStepRole,
  pickMovieForTurn,
  sanitizeRestoredMovieState,
} from '../src/engines/movieRoundEngine';
import {
  createInitialBingoState,
  drawNextBingoBall,
  getNextFiveBingoNumbers,
  sanitizeRestoredBingoState,
  shuffleBingoDeck,
} from '../src/engines/bingoDeckEngine';

function makeItems(prefix: string, count: number, difficulty: 'nino' | 'adulto' = 'nino'): DictionaryItem[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-${i + 1}`,
    text: `${prefix} ${i + 1}`,
    difficulty,
  }));
}

describe('wordDeckEngine', () => {
  it('intercala determinísticamente 25% familiar / 75% general sin repetir en el turno', () => {
    const family = makeItems('fam', 4);
    const general = makeItems('gen', 12);
    const deck = createWordDeck({
      familyItems: family,
      generalItems: general,
      difficulty: 'nino',
      familyRatioPct: 25,
      rng: () => 0.5,
    });

    const drawn = Array.from({ length: 16 }, () => deck.next()!);
    const famCount = drawn.filter((d) => d.source === 'family').length;
    const genCount = drawn.filter((d) => d.source === 'general').length;
    const uniqueIds = new Set(drawn.map((d) => d.item.id));

    expect(famCount).toBe(4);
    expect(genCount).toBe(12);
    expect(uniqueIds.size).toBe(16);
    expect(drawn.every((d) => !d.recycledFrom24h && !d.recycledFromTurn)).toBe(true);
  });

  it('respeta extremos 0% y 100% con respaldo simétrico al agotarse un pool', () => {
    const deck0 = createWordDeck({
      familyItems: makeItems('fam', 2),
      generalItems: makeItems('gen', 2),
      difficulty: 'nino',
      familyRatioPct: 0,
      rng: () => 0.2,
    });
    expect(deck0.next()!.source).toBe('general');
    expect(deck0.next()!.source).toBe('general');
    expect(deck0.next()!.source).toBe('family');

    const deck100 = createWordDeck({
      familyItems: makeItems('fam', 1),
      generalItems: makeItems('gen', 2),
      difficulty: 'nino',
      familyRatioPct: 100,
      rng: () => 0.2,
    });
    expect(deck100.next()!.source).toBe('family');
    expect(deck100.next()!.source).toBe('general');
  });

  it('aplica cascada de 3 niveles: frescas -> LRU 24h -> LRU turno sin devolver null', () => {
    const family = makeItems('fam', 1);
    const general = makeItems('gen', 2);
    const deck = createWordDeck({
      familyItems: family,
      generalItems: general,
      difficulty: 'nino',
      familyRatioPct: 25,
      historyByItemId: {
        'fam-1': 1000,
        'gen-1': 500,
        'gen-2': 2000,
      },
      rng: () => 0.5,
    });

    const first = deck.next()!;
    const second = deck.next()!;
    const third = deck.next()!;
    expect([first.item.id, second.item.id, third.item.id]).toEqual(['gen-1', 'fam-1', 'gen-2']);
    expect(first.recycledFrom24h).toBe(true);

    const fourth = deck.next()!;
    expect(fourth.item.id).toBe('gen-1');
    expect(fourth.recycledFromTurn).toBe(true);
  });

  it('devuelve totalAvailable 0 y next() null si no hay entradas en ese modo', () => {
    const deck = createWordDeck({
      familyItems: makeItems('fam', 2, 'adulto'),
      generalItems: makeItems('gen', 2, 'adulto'),
      difficulty: 'nino',
      familyRatioPct: 25,
    });
    expect(deck.totalAvailable).toBe(0);
    expect(deck.next()).toBeNull();
  });
});

describe('movieRoundEngine', () => {
  it('rota round-robin en 3 equipos x 3 intentos (9 turnos) sin repetir películas', () => {
    const movies = makeItems('mov', 10, 'adulto');
    let state = createInitialMovieRound(['A', 'B', 'C'], 3, 'adulto');
    const seen = new Set<string>();
    const order: string[] = [];

    for (let turn = 0; turn < 9; turn += 1) {
      expect(state.status).toBe('TURN_SETUP');
      order.push(`${state.teams[state.currentTeamIdx].teamName}-${state.currentAttempt}`);
      const picked = pickMovieForTurn(movies, state.currentDifficulty, state.usedMovieIds, () => 0);
      expect(picked).not.toBeNull();
      expect(seen.has(picked!.movie.id)).toBe(false);
      seen.add(picked!.movie.id);

      state = {
        ...state,
        status: 'ANSWER_AWARD',
        currentMovieId: picked!.movie.id,
        usedMovieIds: [...state.usedMovieIds, picked!.movie.id],
      };
      state = advanceMovieTurn(state, turn % 2 === 0);
    }

    expect(order).toEqual(['A-1', 'B-1', 'C-1', 'A-2', 'B-2', 'C-2', 'A-3', 'B-3', 'C-3']);
    expect(seen.size).toBe(9);
    expect(state.status).toBe('ROUND_COMPLETE');
    expect(state.teams.map((t) => t.score)).toEqual([2, 1, 2]);
  });

  it('respalda al otro modo si se agota el elegido y fuerza HIDDEN al restaurar desde REVEALED', () => {
    const movies: DictionaryItem[] = [
      { id: 'n1', text: 'Coco', difficulty: 'nino' },
      { id: 'a1', text: 'Titanic', difficulty: 'adulto' },
    ];
    const p1 = pickMovieForTurn(movies, 'nino', ['n1'], () => 0);
    expect(p1?.movie.id).toBe('a1');
    expect(p1?.usedFallbackMode).toBe(true);
    expect(pickMovieForTurn(movies, 'nino', ['n1', 'a1'])).toBeNull();

    const restored = sanitizeRestoredMovieState({
      ...createInitialMovieRound(['Uno', 'Dos'], 2, 'nino'),
      status: 'REVEALED',
      currentMovieId: 'n1',
    });
    expect(restored.status).toBe('HIDDEN');
  });

  it('asigna tiempos X/Y/Z según posición de relevo (2 y 5 personas) y migra estados legacy sin memberCount', () => {
    const timings = { firstActorSec: 25, relayActorSec: 15, finalGuessSec: 25 };

    // Equipo de 2 personas: 1.ª actúa (X), 2.ª adivina (Z), sin relevos intermedios
    expect(getRelayStepRole(1, 2)).toBe('first');
    expect(getRelayStepRole(2, 2)).toBe('final');
    expect(getRelayStepDurationSec(1, 2, timings)).toBe(25);
    expect(getRelayStepDurationSec(2, 2, timings)).toBe(25);

    // Equipo de 5 personas: 1->X(25), 2..4->Y(15), 5->Z(25)
    expect([1, 2, 3, 4, 5].map((s) => getRelayStepDurationSec(s, 5, timings))).toEqual([25, 15, 15, 15, 25]);

    const customRound = createInitialMovieRound(
      [
        { teamName: 'Primos', memberCount: 3 },
        { teamName: 'Tíos', memberCount: 6 },
      ],
      2,
      'adulto',
    );
    expect(customRound.teams.map((t) => t.memberCount)).toEqual([3, 6]);
    expect(customRound.relayStep).toBe(1);

    // Retrocompatibilidad con active_state.json guardado antes del feature de relevos
    const legacyState = {
      status: 'ACTING_HIDDEN' as const,
      teams: [
        { id: 'team-1', teamName: 'A', score: 1 },
        { id: 'team-2', teamName: 'B', score: 0 },
      ],
      attemptsPerTeam: 3,
      currentTeamIdx: 0,
      currentAttempt: 1,
      usedMovieIds: ['m1'],
      currentMovieId: 'm1',
      currentDifficulty: 'adulto' as const,
    };
    const migrated = sanitizeRestoredMovieState(legacyState);
    expect(migrated.teams.every((t) => t.memberCount === 4)).toBe(true);
    expect(migrated.relayStep).toBe(1);
  });
});

describe('bingoDeckEngine', () => {
  it('baraja 1..N sin duplicados ni faltantes y mantiene ventana de próximos 5 números', () => {
    const deck = shuffleBingoDeck(75, () => 0.42);
    expect(deck).toHaveLength(75);
    expect(new Set(deck).size).toBe(75);
    const sorted = [...deck].sort((a, b) => a - b);
    expect(sorted[0]).toBe(1);
    expect(sorted[74]).toBe(75);

    const state = createInitialBingoState(10, 4, () => 0.5, () => 1000);
    expect(state.status).toBe('RUNNING');
    expect(state.deckOrder).toHaveLength(10);
    expect(getNextFiveBingoNumbers(state.deckOrder, state.drawnNumbers.length)).toEqual(
      state.deckOrder.slice(0, 5),
    );
  });

  it('extrae todas las bolas hasta FINISHED, actualiza últimos 5 y devuelve null al terminar', () => {
    let state = createInitialBingoState(6, 3, () => 0.25, () => 1000);
    const seen: number[] = [];

    for (let i = 0; i < 6; i += 1) {
      const result = drawNextBingoBall(state, () => 1000 + i);
      expect(result.drawnNumber).not.toBeNull();
      seen.push(result.drawnNumber!);
      state = result.nextState;
      if (i < 5) {
        expect(state.status).toBe('RUNNING');
      } else {
        expect(state.status).toBe('FINISHED');
        expect(getNextFiveBingoNumbers(state.deckOrder, state.drawnNumbers.length)).toEqual([]);
      }
    }

    expect(seen).toHaveLength(6);
    expect(new Set(seen).size).toBe(6);
    expect(state.drawnNumbers).toEqual(seen);
    expect(drawNextBingoBall(state).drawnNumber).toBeNull();
  });

  it('degrada RUNNING a PAUSED al restaurar tras Cmd+R y respeta PAUSED/FINISHED', () => {
    const running = createInitialBingoState(90, 4, () => 0.1, () => 1000);
    expect(sanitizeRestoredBingoState(running).status).toBe('PAUSED');

    const paused = { ...running, status: 'PAUSED' as const };
    expect(sanitizeRestoredBingoState(paused).status).toBe('PAUSED');

    const finished = { ...running, status: 'FINISHED' as const, drawnNumbers: running.deckOrder };
    expect(sanitizeRestoredBingoState(finished).status).toBe('FINISHED');
  });
});
