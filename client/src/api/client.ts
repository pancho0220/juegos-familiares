import type {
  ActiveStateFile,
  AddDictionaryItemsResponse,
  ApiErrorBody,
  AuthStatusResponse,
  BingoActiveState,
  DictionariesResponse,
  DictionaryItem,
  DictionaryPool,
  Difficulty,
  HealthStatus,
  HistoryEntry,
  MovieActiveState,
  ScoresFile,
  SettingsFile,
  SettingsPatch,
  WordGuessScoreEntry,
} from '@shared/types';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'No se pudo conectar con el servidor local (127.0.0.1:4027).');
  }

  const text = await res.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    throw new ApiError(res.status, 'INVALID_RESPONSE', `Respuesta inesperada del servidor (HTTP ${res.status}).`);
  }

  if (!res.ok) {
    const errBody = parsed as Partial<ApiErrorBody> | null;
    throw new ApiError(
      res.status,
      errBody?.error?.code ?? 'HTTP_ERROR',
      errBody?.error?.message ?? `Error HTTP ${res.status}`,
      errBody?.error?.details,
    );
  }

  return parsed as T;
}

// Cola serializada ligera por juego para persistir active_state en orden sin bloquear la UI
const activeStateQueues: Record<'movie-guess' | 'bingo', Promise<unknown>> = {
  'movie-guess': Promise.resolve(),
  bingo: Promise.resolve(),
};

function enqueueActiveState<T>(game: 'movie-guess' | 'bingo', task: () => Promise<T>): Promise<T> {
  const next = activeStateQueues[game].catch(() => undefined).then(task);
  activeStateQueues[game] = next;
  return next;
}

export const api = {
  getAuthStatus: () => request<AuthStatusResponse>('/api/auth/status'),
  login: (user: string, password: string) =>
    request<{ ok: boolean; user?: string; expiresAt?: number }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ user, password }),
    }),

  getHealth: () => request<HealthStatus>('/api/health'),

  getSettings: () => request<SettingsFile>('/api/settings'),
  updateSettings: (patch: SettingsPatch) =>
    request<SettingsFile>('/api/settings', {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),

  getDictionaries: () => request<DictionariesResponse>('/api/dictionaries'),
  addDictionaryItems: (pool: DictionaryPool, items: Array<{ text: string; difficulty: Difficulty }>) =>
    request<AddDictionaryItemsResponse>(`/api/dictionaries/${pool}/items`, {
      method: 'POST',
      body: JSON.stringify({ items }),
    }),
  updateDictionaryItem: (
    pool: DictionaryPool,
    id: string,
    patch: { text?: string; difficulty?: Difficulty },
  ) =>
    request<DictionaryItem>(`/api/dictionaries/${pool}/items/${id}`, {
      method: 'PUT',
      body: JSON.stringify(patch),
    }),
  deleteDictionaryItem: (pool: DictionaryPool, id: string) =>
    request<{ deletedId: string }>(`/api/dictionaries/${pool}/items/${id}`, {
      method: 'DELETE',
    }),

  getScores: () => request<ScoresFile>('/api/scores'),
  saveWordGuessScore: (payload: { playerName: string; difficulty: Difficulty; score: number }) =>
    request<WordGuessScoreEntry>('/api/scores/word-guess', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  clearScores: (game: 'word-guess' | 'movie-guess') =>
    request<{ cleared: string }>(`/api/scores/${game}`, { method: 'DELETE' }),

  getWordGuessHistory: () => request<{ items: HistoryEntry[] }>('/api/history/word-guess'),
  markWordGuessHistory: (itemIds: string[]) =>
    request<{ marked: number }>('/api/history/word-guess/mark', {
      method: 'POST',
      body: JSON.stringify({ itemIds }),
    }),
  clearWordGuessHistory: () =>
    request<{ cleared: boolean }>('/api/history/word-guess', { method: 'DELETE' }),

  getActiveState: () => request<ActiveStateFile>('/api/active-state'),
  saveMovieActiveState: (state: MovieActiveState, syncScores = false) =>
    enqueueActiveState('movie-guess', () =>
      request<MovieActiveState>('/api/active-state/movie-guess', {
        method: 'PUT',
        body: JSON.stringify({ state, syncScores }),
      }),
    ),
  saveBingoActiveState: (state: BingoActiveState) =>
    enqueueActiveState('bingo', () =>
      request<BingoActiveState>('/api/active-state/bingo', {
        method: 'PUT',
        body: JSON.stringify({ state }),
      }),
    ),
  clearActiveState: (game: 'movie-guess' | 'bingo') =>
    enqueueActiveState(game, () =>
      request<{ cleared: string }>(`/api/active-state/${game}`, { method: 'DELETE' }),
    ),
};
