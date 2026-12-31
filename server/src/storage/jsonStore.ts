import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  ActiveStateFile,
  DictionariesFile,
  Difficulty,
  DictionaryPool,
  HistoryFile,
  ScoresFile,
  SettingsFile,
} from '../../../shared/types.js';
import { mergeSettingsDefaults, migrateDifficulty } from '../utils/normalize.js';

export const DAY_MS = 86_400_000;
export const SEVEN_DAYS_MS = 7 * DAY_MS;

export interface StoreDomains {
  dictionaries: DictionariesFile;
  settings: SettingsFile;
  history: HistoryFile;
  scores: ScoresFile;
  active_state: ActiveStateFile;
}

export type DomainName = keyof StoreDomains;

const DOMAIN_FILES: Record<DomainName, string> = {
  dictionaries: 'dictionaries.json',
  settings: 'settings.json',
  history: 'history.json',
  scores: 'scores.json',
  active_state: 'active_state.json',
};

const FALLBACK_DEFAULTS: StoreDomains = {
  dictionaries: { schemaVersion: 1, general: [], family: [], movies: [] },
  settings: {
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
    movieGuess: {
      swapWindowSec: 60,
      defaultAttempts: 3,
      defaultDifficulty: 'adulto',
      firstActorSec: 25,
      relayActorSec: 15,
      finalGuessSec: 25,
      defaultTeamSize: 4,
      melodyEnabled: true,
    },
    bingo: {
      defaultMaxNumber: 90,
      defaultIntervalSec: 4,
    },
  },
  history: { schemaVersion: 1, wordGuess: [] },
  scores: { schemaVersion: 1, wordGuess: [], movieGuess: [] },
  active_state: { schemaVersion: 1, movieGuess: null, bingo: null },
};

export interface JsonStoreOptions {
  dataDir: string;
  defaultsDir: string;
  now?: () => number;
}

export class JsonStore {
  private readonly dataDir: string;
  private readonly defaultsDir: string;
  private readonly now: () => number;
  private state: StoreDomains = structuredClone(FALLBACK_DEFAULTS);
  private queues: Record<DomainName, Promise<void>> = {
    dictionaries: Promise.resolve(),
    settings: Promise.resolve(),
    history: Promise.resolve(),
    scores: Promise.resolve(),
    active_state: Promise.resolve(),
  };
  private recoveryWarnings: string[] = [];
  private lastWriteAt: number | null = null;

  constructor(options: JsonStoreOptions) {
    this.dataDir = options.dataDir;
    this.defaultsDir = options.defaultsDir;
    this.now = options.now ?? (() => Date.now());
  }

  async init(): Promise<void> {
    await fs.mkdir(this.dataDir, { recursive: true });
    this.recoveryWarnings = [];

    const domains: DomainName[] = ['dictionaries', 'settings', 'history', 'scores', 'active_state'];
    for (const domain of domains) {
      const def = await this.readDefault(domain);
      const dataPath = path.join(this.dataDir, DOMAIN_FILES[domain]);
      let loaded: StoreDomains[typeof domain] | null = null;

      try {
        const raw = await fs.readFile(dataPath, 'utf8');
        loaded = JSON.parse(raw) as StoreDomains[typeof domain];
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if (code === 'ENOENT') {
          await this.atomicWrite(domain, def);
          loaded = structuredClone(def);
        } else {
          const ts = this.now();
          const bakPath = path.join(this.dataDir, `${DOMAIN_FILES[domain]}.corrupt.${ts}.bak`);
          try {
            await fs.rename(dataPath, bakPath);
          } catch {
            // ignore rename failure if file vanished
          }
          const warn = `Archivo ${DOMAIN_FILES[domain]} dañado; respaldado como ${path.basename(bakPath)} y restaurado desde defaults.`;
          this.recoveryWarnings.push(warn);
          console.warn(`[JsonStore] ${warn}`);
          await this.atomicWrite(domain, def);
          loaded = structuredClone(def);
        }
      }

      if (domain === 'settings') {
        const baseDef = mergeSettingsDefaults(FALLBACK_DEFAULTS.settings, def as Partial<SettingsFile>);
        const merged = mergeSettingsDefaults(baseDef, loaded as Partial<SettingsFile>);
        this.state.settings = merged;
        if (JSON.stringify(merged) !== JSON.stringify(loaded)) {
          await this.atomicWrite('settings', merged);
        }
      } else if (domain === 'dictionaries') {
        const dict = loaded as DictionariesFile;
        const defDict = def as DictionariesFile;
        let changed = false;
        const migrateList = (list: unknown): DictionariesFile['general'] => {
          if (!Array.isArray(list)) return [];
          return list.map((item) => {
            const migrated = migrateDifficulty(item.difficulty);
            if (migrated !== item.difficulty) changed = true;
            return { ...item, difficulty: migrated };
          });
        };

        const nextDict: DictionariesFile = {
          schemaVersion: 1,
          general: migrateList(dict.general),
          family: migrateList(dict.family),
          movies: migrateList(dict.movies),
        };
        for (const pool of ['general', 'family', 'movies'] as const) {
          if (nextDict[pool].length === 0 && defDict[pool].length > 0) {
            nextDict[pool] = structuredClone(defDict[pool]);
            changed = true;
          }
        }
        this.state.dictionaries = nextDict;
        if (changed) {
          await this.atomicWrite('dictionaries', nextDict);
        }
      } else if (domain === 'history') {
        const hist = loaded as HistoryFile;
        const cutoff = this.now() - DAY_MS;
        const pruned = (Array.isArray(hist.wordGuess) ? hist.wordGuess : []).filter(
          (entry) => typeof entry?.usedAt === 'number' && entry.usedAt >= cutoff,
        );
        const nextHist: HistoryFile = { schemaVersion: 1, wordGuess: pruned };
        this.state.history = nextHist;
        if (pruned.length !== (hist.wordGuess?.length ?? 0)) {
          await this.atomicWrite('history', nextHist);
        }
      } else if (domain === 'scores') {
        const sc = loaded as ScoresFile;
        const cutoff = this.now() - SEVEN_DAYS_MS;
        let migratedAny = false;
        const wg = (Array.isArray(sc.wordGuess) ? sc.wordGuess : [])
          .filter((entry) => typeof entry?.recordedAt === 'number' && entry.recordedAt >= cutoff)
          .map((entry) => {
            const diff = migrateDifficulty(entry.difficulty);
            if (diff !== entry.difficulty) migratedAny = true;
            return { ...entry, difficulty: diff };
          });
        const mg = (Array.isArray(sc.movieGuess) ? sc.movieGuess : []).filter(
          (entry) => typeof entry?.recordedAt === 'number' && entry.recordedAt >= cutoff,
        );
        const nextScores: ScoresFile = { schemaVersion: 1, wordGuess: wg, movieGuess: mg };
        this.state.scores = nextScores;
        const purgedCount =
          ((sc.wordGuess?.length ?? 0) - wg.length) + ((sc.movieGuess?.length ?? 0) - mg.length);
        if (purgedCount > 0 || migratedAny) {
          if (purgedCount > 0) {
            console.log(`[JsonStore] Purgados ${purgedCount} puntajes con más de 7 días de antigüedad.`);
          }
          await this.atomicWrite('scores', nextScores);
        }
      } else {
        this.state.active_state = loaded as ActiveStateFile;
      }
    }
  }

  get<K extends DomainName>(domain: K): StoreDomains[K] {
    return structuredClone(this.state[domain]);
  }

  getRecoveryWarnings(): string[] {
    return [...this.recoveryWarnings];
  }

  getLastWriteAt(): number | null {
    return this.lastWriteAt;
  }

  getDictionaryCounts(): Record<DictionaryPool, Record<Difficulty, number>> {
    const empty = (): Record<Difficulty, number> => ({ nino: 0, adulto: 0 });
    const counts: Record<DictionaryPool, Record<Difficulty, number>> = {
      general: empty(),
      family: empty(),
      movies: empty(),
    };
    for (const pool of ['general', 'family', 'movies'] as const) {
      for (const item of this.state.dictionaries[pool]) {
        if (item.difficulty in counts[pool]) {
          counts[pool][item.difficulty] += 1;
        }
      }
    }
    return counts;
  }

  async save<K extends DomainName>(
    domain: K,
    updater: (current: StoreDomains[K]) => StoreDomains[K],
  ): Promise<StoreDomains[K]> {
    let result!: StoreDomains[K];
    const run = async (): Promise<void> => {
      const draft = structuredClone(this.state[domain]);
      const next = updater(draft);
      await this.atomicWrite(domain, next);
      this.state[domain] = next;
      this.lastWriteAt = this.now();
      result = structuredClone(next);
    };

    const nextQueue = this.queues[domain].catch(() => undefined).then(run);
    this.queues[domain] = nextQueue;
    await nextQueue;
    return result;
  }

  private async readDefault<K extends DomainName>(domain: K): Promise<StoreDomains[K]> {
    const defPath = path.join(this.defaultsDir, DOMAIN_FILES[domain]);
    try {
      const raw = await fs.readFile(defPath, 'utf8');
      return JSON.parse(raw) as StoreDomains[K];
    } catch {
      return structuredClone(FALLBACK_DEFAULTS[domain]);
    }
  }

  private async atomicWrite<K extends DomainName>(domain: K, payload: StoreDomains[K]): Promise<void> {
    const targetPath = path.join(this.dataDir, DOMAIN_FILES[domain]);
    const tmpPath = `${targetPath}.${process.pid}.${this.now()}.${Math.random().toString(16).slice(2)}.tmp`;
    const serialized = `${JSON.stringify(payload, null, 2)}\n`;
    await fs.writeFile(tmpPath, serialized, 'utf8');
    await fs.rename(tmpPath, targetPath);
  }
}
