export type Difficulty = 'nino' | 'adulto';
export type DictionaryPool = 'general' | 'family' | 'movies';
export type GameSlug = 'word-guess' | 'movie-guess' | 'bingo';

export interface DictionaryItem {
  id: string;
  text: string;
  difficulty: Difficulty;
}

export interface DictionariesFile {
  schemaVersion: 1;
  general: DictionaryItem[];
  family: DictionaryItem[];
  movies: DictionaryItem[];
}

export interface WordGuessSettings {
  baseDurationSec: number;
  easyBonusSec: number;
  countdownSec: number;
  debounceMs: number;
  familyRatioPct: number;
  noRepeat24h: boolean;
  defaultDifficulty: Difficulty;
}

export interface MovieGuessSettings {
  swapWindowSec: number;
  defaultAttempts: number;
  defaultDifficulty: Difficulty;
  firstActorSec: number;
  relayActorSec: number;
  finalGuessSec: number;
  defaultTeamSize: number;
  melodyEnabled: boolean;
}

export interface BingoSettings {
  defaultMaxNumber: number;
  defaultIntervalSec: number;
}

export interface SettingsFile {
  schemaVersion: 1;
  wordGuess: WordGuessSettings;
  movieGuess: MovieGuessSettings;
  bingo: BingoSettings;
}

export interface SettingsPatch {
  wordGuess?: Partial<WordGuessSettings>;
  movieGuess?: Partial<MovieGuessSettings>;
  bingo?: Partial<BingoSettings>;
}

export interface HistoryEntry {
  itemId: string;
  usedAt: number;
}

export interface HistoryFile {
  schemaVersion: 1;
  wordGuess: HistoryEntry[];
}

export interface WordGuessScoreEntry {
  id: string;
  playerName: string;
  difficulty: Difficulty;
  score: number;
  recordedAt: number;
}

export interface MovieGuessScoreEntry {
  id: string;
  teamName: string;
  score: number;
  recordedAt: number;
}

export interface ScoresFile {
  schemaVersion: 1;
  wordGuess: WordGuessScoreEntry[];
  movieGuess: MovieGuessScoreEntry[];
}

export interface MovieTeam {
  id: string;
  teamName: string;
  score: number;
  memberCount?: number;
}

export interface MovieActiveState {
  status: 'TURN_SETUP' | 'HIDDEN' | 'REVEALED' | 'ACTING_HIDDEN' | 'ANSWER_AWARD' | 'ROUND_COMPLETE';
  teams: MovieTeam[];
  attemptsPerTeam: number;
  currentTeamIdx: number;
  currentAttempt: number;
  usedMovieIds: string[];
  currentMovieId: string | null;
  currentDifficulty: Difficulty;
  relayStep?: number;
}

export interface AuthStatusResponse {
  authEnabled: boolean;
  authenticated: boolean;
  user?: string;
  expiresAt?: number;
}

export interface BingoActiveState {
  status: 'IDLE' | 'RUNNING' | 'PAUSED' | 'FINISHED';
  maxNumber: number;
  intervalSec: number;
  deckOrder: number[];
  drawnNumbers: number[];
  updatedAt: number;
}

export interface ActiveStateFile {
  schemaVersion: 1;
  movieGuess: MovieActiveState | null;
  bingo: BingoActiveState | null;
}

export interface HealthStatus {
  ok: boolean;
  countsByPool: Record<DictionaryPool, Record<Difficulty, number>>;
  recoveryWarnings: string[];
  lastWriteAt: number | null;
  bingoAudio?: {
    present: number;
    expected: number;
    minBytes: number;
  };
}

export interface DictionariesResponse {
  dictionaries: DictionariesFile;
  countsByPool: Record<DictionaryPool, Record<Difficulty, number>>;
}

export interface AddDictionaryItemsResponse {
  added: DictionaryItem[];
  skippedDuplicates: number;
  skippedEmpty: number;
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
}
