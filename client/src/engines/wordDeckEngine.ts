import type { DictionaryItem, Difficulty } from '@shared/types';

export interface WordDeckOptions {
  familyItems: DictionaryItem[];
  generalItems: DictionaryItem[];
  difficulty: Difficulty;
  familyRatioPct: number;
  /** Mapa itemId -> usedAt (ms UTC) solo cuando noRepeat24h está activado */
  historyByItemId?: Record<string, number>;
  rng?: () => number;
}

export interface DrawnWord {
  item: DictionaryItem;
  source: 'family' | 'general';
  recycledFrom24h: boolean;
  recycledFromTurn: boolean;
}

export interface WordDeck {
  readonly totalAvailable: number;
  next: () => DrawnWord | null;
}

function shuffle<T>(items: T[], rng: () => number): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

export function createWordDeck({
  familyItems,
  generalItems,
  difficulty,
  familyRatioPct,
  historyByItemId = {},
  rng = Math.random,
}: WordDeckOptions): WordDeck {
  const ratio = Math.max(0, Math.min(100, familyRatioPct));

  const famFiltered = familyItems.filter((item) => item.difficulty === difficulty);
  const genFiltered = generalItems.filter((item) => item.difficulty === difficulty);
  const totalAvailable = famFiltered.length + genFiltered.length;

  // Nivel 1: frescas (no presentes en historyByItemId), barajadas con Fisher-Yates
  const freshFamily = shuffle(
    famFiltered.filter((item) => historyByItemId[item.id] === undefined),
    rng,
  );
  const freshGeneral = shuffle(
    genFiltered.filter((item) => historyByItemId[item.id] === undefined),
    rng,
  );

  // Nivel 2: usadas en las últimas 24 h ordenadas por usedAt más antiguo primero (LRU 24 h)
  const historyPool: Array<{ item: DictionaryItem; source: 'family' | 'general'; usedAt: number }> = [
    ...famFiltered
      .filter((item) => historyByItemId[item.id] !== undefined)
      .map((item) => ({ item, source: 'family' as const, usedAt: historyByItemId[item.id] })),
    ...genFiltered
      .filter((item) => historyByItemId[item.id] !== undefined)
      .map((item) => ({ item, source: 'general' as const, usedAt: historyByItemId[item.id] })),
  ].sort((a, b) => a.usedAt - b.usedAt);

  // Nivel 3: historial LRU del turno actual por si un solo turno agota todo
  const turnLru: Array<{ item: DictionaryItem; source: 'family' | 'general' }> = [];

  let acc = 0;

  return {
    totalAvailable,
    next(): DrawnWord | null {
      if (totalAvailable === 0) {
        return null;
      }

      // Nivel 1: frescas con acumulador proporcional determinista + respaldo simétrico family <-> general
      if (freshFamily.length > 0 || freshGeneral.length > 0) {
        acc += ratio;
        let pickFamily = false;
        if (acc >= 100) {
          acc -= 100;
          pickFamily = true;
        }

        let picked: { item: DictionaryItem; source: 'family' | 'general' };
        if (pickFamily && freshFamily.length > 0) {
          picked = { item: freshFamily.shift()!, source: 'family' };
        } else if (!pickFamily && freshGeneral.length > 0) {
          picked = { item: freshGeneral.shift()!, source: 'general' };
        } else if (freshGeneral.length > 0) {
          picked = { item: freshGeneral.shift()!, source: 'general' };
        } else {
          picked = { item: freshFamily.shift()!, source: 'family' };
        }

        turnLru.push(picked);
        return {
          item: picked.item,
          source: picked.source,
          recycledFrom24h: false,
          recycledFromTurn: false,
        };
      }

      // Nivel 2: respaldo LRU de palabras usadas en las últimas 24 h
      if (historyPool.length > 0) {
        const oldest = historyPool.shift()!;
        turnLru.push({ item: oldest.item, source: oldest.source });
        return {
          item: oldest.item,
          source: oldest.source,
          recycledFrom24h: true,
          recycledFromTurn: false,
        };
      }

      // Nivel 3: respaldo LRU del turno actual para nunca frenar el reloj
      const oldestTurn = turnLru.shift();
      if (!oldestTurn) {
        return null;
      }
      turnLru.push(oldestTurn);
      return {
        item: oldestTurn.item,
        source: oldestTurn.source,
        recycledFrom24h: false,
        recycledFromTurn: true,
      };
    },
  };
}
