import crypto from 'node:crypto';
import { Router } from 'express';
import type {
  AddDictionaryItemsResponse,
  DictionariesResponse,
  DictionaryItem,
  HealthStatus,
} from '../../../shared/types.js';
import type { JsonStore } from '../storage/jsonStore.js';
import {
  cleanDisplayText,
  isDictionaryPool,
  isDifficulty,
  mergeSettingsDefaults,
  normalizeText,
  validateSettingsPatch,
} from '../utils/normalize.js';

export interface ContentRoutesOptions {
  store: JsonStore;
  bingoAudioStatus?: HealthStatus['bingoAudio'];
}

export function createContentRoutes({ store, bingoAudioStatus }: ContentRoutesOptions): Router {
  const router = Router();

  router.get('/health', (_req, res) => {
    const payload: HealthStatus = {
      ok: true,
      countsByPool: store.getDictionaryCounts(),
      recoveryWarnings: store.getRecoveryWarnings(),
      lastWriteAt: store.getLastWriteAt(),
      ...(bingoAudioStatus ? { bingoAudio: bingoAudioStatus } : {}),
    };
    res.json(payload);
  });

  router.get('/settings', (_req, res) => {
    res.json(store.get('settings'));
  });

  router.put('/settings', async (req, res, next) => {
    try {
      const validated = validateSettingsPatch(req.body);
      if (!validated.ok) {
        res.status(400).json({
          error: {
            code: 'INVALID_SETTINGS',
            message: 'Algunos parámetros de configuración son inválidos.',
            details: validated.errors,
          },
        });
        return;
      }
      const updated = await store.save('settings', (current) =>
        mergeSettingsDefaults(current, validated.value as Partial<typeof current>),
      );
      res.json(updated);
    } catch (err) {
      next(err);
    }
  });

  router.get('/dictionaries', (_req, res) => {
    const payload: DictionariesResponse = {
      dictionaries: store.get('dictionaries'),
      countsByPool: store.getDictionaryCounts(),
    };
    res.json(payload);
  });

  router.post('/dictionaries/:pool/items', async (req, res, next) => {
    try {
      const { pool } = req.params;
      if (!isDictionaryPool(pool)) {
        res.status(400).json({
          error: { code: 'INVALID_POOL', message: 'Diccionario inválido. Usa general, family o movies.' },
        });
        return;
      }

      const rawItems = Array.isArray(req.body?.items)
        ? req.body.items
        : req.body?.text !== undefined
          ? [req.body]
          : null;

      if (!rawItems || rawItems.length === 0) {
        res.status(400).json({
          error: { code: 'INVALID_PAYLOAD', message: 'Debes enviar al menos un elemento con texto y dificultad.' },
        });
        return;
      }

      for (const entry of rawItems) {
        if (!entry || typeof entry !== 'object' || typeof entry.text !== 'string' || !isDifficulty(entry.difficulty)) {
          res.status(400).json({
            error: {
              code: 'INVALID_ITEM',
              message: 'Cada elemento debe incluir texto (string) y dificultad (nino o adulto).',
            },
          });
          return;
        }
      }

      const added: DictionaryItem[] = [];
      let skippedDuplicates = 0;
      let skippedEmpty = 0;

      await store.save('dictionaries', (current) => {
        const seen = new Set(current[pool].map((item) => normalizeText(item.text)));
        for (const entry of rawItems) {
          const text = cleanDisplayText(entry.text);
          if (!text) {
            skippedEmpty += 1;
            continue;
          }
          const key = normalizeText(text);
          if (seen.has(key)) {
            skippedDuplicates += 1;
            continue;
          }
          seen.add(key);
          const item: DictionaryItem = {
            id: crypto.randomUUID(),
            text,
            difficulty: entry.difficulty,
          };
          current[pool].push(item);
          added.push(item);
        }
        return current;
      });

      const response: AddDictionaryItemsResponse = {
        added,
        skippedDuplicates,
        skippedEmpty,
      };
      res.status(201).json(response);
    } catch (err) {
      next(err);
    }
  });

  router.put('/dictionaries/:pool/items/:id', async (req, res, next) => {
    try {
      const { pool, id } = req.params;
      if (!isDictionaryPool(pool)) {
        res.status(400).json({
          error: { code: 'INVALID_POOL', message: 'Diccionario inválido.' },
        });
        return;
      }

      const { text, difficulty } = req.body ?? {};
      if (text !== undefined && (typeof text !== 'string' || !cleanDisplayText(text))) {
        res.status(400).json({
          error: { code: 'INVALID_TEXT', message: 'El texto no puede estar vacío.' },
        });
        return;
      }
      if (difficulty !== undefined && !isDifficulty(difficulty)) {
        res.status(400).json({
          error: { code: 'INVALID_DIFFICULTY', message: 'Dificultad inválida.' },
        });
        return;
      }

      const currentDict = store.get('dictionaries');
      const existing = currentDict[pool].find((item) => item.id === id);
      if (!existing) {
        res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Elemento no encontrado.' },
        });
        return;
      }

      const nextText = text !== undefined ? cleanDisplayText(text) : existing.text;
      const nextKey = normalizeText(nextText);
      const duplicate = currentDict[pool].some(
        (item) => item.id !== id && normalizeText(item.text) === nextKey,
      );
      if (duplicate) {
        res.status(409).json({
          error: { code: 'DUPLICATE_ITEM', message: 'Ya existe una entrada equivalente en este diccionario.' },
        });
        return;
      }

      let updatedItem!: DictionaryItem;
      await store.save('dictionaries', (current) => {
        const idx = current[pool].findIndex((item) => item.id === id);
        if (idx >= 0) {
          current[pool][idx] = {
            ...current[pool][idx],
            text: nextText,
            difficulty: difficulty ?? current[pool][idx].difficulty,
          };
          updatedItem = current[pool][idx];
        }
        return current;
      });

      res.json(updatedItem);
    } catch (err) {
      next(err);
    }
  });

  router.delete('/dictionaries/:pool/items/:id', async (req, res, next) => {
    try {
      const { pool, id } = req.params;
      if (!isDictionaryPool(pool)) {
        res.status(400).json({
          error: { code: 'INVALID_POOL', message: 'Diccionario inválido.' },
        });
        return;
      }

      const exists = store.get('dictionaries')[pool].some((item) => item.id === id);
      if (!exists) {
        res.status(404).json({
          error: { code: 'NOT_FOUND', message: 'Elemento no encontrado.' },
        });
        return;
      }

      await store.save('dictionaries', (current) => {
        current[pool] = current[pool].filter((item) => item.id !== id);
        return current;
      });

      res.json({ deletedId: id });
    } catch (err) {
      next(err);
    }
  });

  return router;
}
