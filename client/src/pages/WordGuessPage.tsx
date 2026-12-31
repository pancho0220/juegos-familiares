import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  DictionariesFile,
  Difficulty,
  SettingsFile,
  WordGuessScoreEntry,
} from '@shared/types';
import { api, ApiError } from '../api/client';
import { audioEngine } from '../engines/audioEngine';
import { createWordDeck, type DrawnWord, type WordDeck } from '../engines/wordDeckEngine';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';
import { useWallClockTimer } from '../hooks/useWallClockTimer';
import { SegmentedDifficulty } from '../components/SegmentedDifficulty';

type TurnPhase = 'SETUP' | 'COUNTDOWN_10S' | 'PLAYING' | 'SUMMARY';

interface WordGuessPageProps {
  settings: SettingsFile;
  onActiveChange: (active: boolean) => void;
  onCelebration: () => void;
}

function fitClassForText(text: string): string {
  const len = text.length;
  if (len <= 12) return 'fit-xl';
  if (len <= 24) return 'fit-lg';
  if (len <= 40) return 'fit-md';
  return 'fit-sm';
}

function formatClock(ms: number): string {
  const totalSec = Math.ceil(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

function formatSessionDate(ts: number): string {
  return new Date(ts).toLocaleString('es-MX', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function WordGuessPage({ settings, onActiveChange, onCelebration }: WordGuessPageProps) {
  const wgSettings = settings.wordGuess;

  const [phase, setPhase] = useState<TurnPhase>('SETUP');
  const [playerName, setPlayerName] = useState('');
  const [difficulty, setDifficulty] = useState<Difficulty>(wgSettings.defaultDifficulty);

  const [dictionaries, setDictionaries] = useState<DictionariesFile | null>(null);
  const [scores, setScores] = useState<WordGuessScoreEntry[]>([]);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savingScore, setSavingScore] = useState(false);

  // Active turn state
  const deckRef = useRef<WordDeck | null>(null);
  const [currentDrawn, setCurrentDrawn] = useState<DrawnWord | null>(null);
  const [wordAnimKey, setWordAnimKey] = useState(0);
  const [turnScore, setTurnScore] = useState(0);
  const [adjustedScore, setAdjustedScore] = useState(0);
  const [scoredItemIds, setScoredItemIds] = useState<string[]>([]);
  const [recycledNotice, setRecycledNotice] = useState<string | null>(null);

  // Timers & cooldown
  const [countdownResetKey, setCountdownResetKey] = useState(0);
  const [playResetKey, setPlayResetKey] = useState(0);
  const lastActionAtRef = useRef<number>(0);
  const [pressedSide, setPressedSide] = useState<'miss' | 'ok' | null>(null);
  const [cooling, setCooling] = useState(false);

  const resolvedDurationSec =
    difficulty === 'nino' ? wgSettings.baseDurationSec + wgSettings.easyBonusSec : wgSettings.baseDurationSec;

  const isActive = phase !== 'SETUP';
  useUnsavedGuard(phase === 'PLAYING' || phase === 'SUMMARY');

  useEffect(() => {
    onActiveChange(isActive);
    return () => onActiveChange(false);
  }, [isActive, onActiveChange]);

  const loadData = useCallback(async () => {
    try {
      const [dictRes, scoreRes] = await Promise.all([api.getDictionaries(), api.getScores()]);
      setDictionaries(dictRes.dictionaries);
      setScores(scoreRes.wordGuess);
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'No se pudieron cargar los datos del juego.');
    }
  }, []);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const beginPlaying = useCallback(() => {
    const deck = deckRef.current;
    if (!deck) return;
    const first = deck.next();
    if (!first) {
      setErrorMsg('No hay palabras disponibles en esta dificultad.');
      setPhase('SETUP');
      return;
    }
    setCurrentDrawn(first);
    setWordAnimKey((k) => k + 1);
    setTurnScore(0);
    setAdjustedScore(0);
    setScoredItemIds([]);
    setRecycledNotice(
      first.recycledFrom24h
        ? 'Se reutilizaron palabras vistas anteriormente en las últimas 24 h.'
        : first.recycledFromTurn
          ? 'Se agotó el mazo y se reciclaron palabras antiguas.'
          : null,
    );
    lastActionAtRef.current = 0;
    audioEngine.playStart();
    setPlayResetKey((k) => k + 1);
    setPhase('PLAYING');
  }, []);

  const finishTurn = useCallback(() => {
    // Al llegar a 0:00 se descarta inmediatamente la palabra en pantalla sin contarla ni marcarla en 24h
    setCurrentDrawn(null);
    setPressedSide(null);
    setCooling(false);
    audioEngine.playTimeUp();
    onCelebration();
    setPhase('SUMMARY');
  }, [onCelebration]);

  const countdownRemainingMs = useWallClockTimer({
    running: phase === 'COUNTDOWN_10S',
    durationMs: wgSettings.countdownSec * 1000,
    resetKey: countdownResetKey,
    onSecondTick: (sec) => audioEngine.playTick(sec <= 3),
    onExpire: beginPlaying,
  });

  const playRemainingMs = useWallClockTimer({
    running: phase === 'PLAYING',
    durationMs: resolvedDurationSec * 1000,
    resetKey: playResetKey,
    onSecondTick: (sec) => {
      if (sec <= 10) audioEngine.playTick(sec <= 3);
    },
    onExpire: finishTurn,
  });

  const handleStartSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    audioEngine.unlock();
    const cleanName = playerName.trim();
    if (!cleanName) {
      setErrorMsg('Escribe el nombre del jugador antes de comenzar.');
      return;
    }
    if (!dictionaries) {
      setErrorMsg('Cargando diccionarios...');
      return;
    }

    let historyByItemId: Record<string, number> = {};
    if (wgSettings.noRepeat24h) {
      try {
        const h = await api.getWordGuessHistory();
        historyByItemId = Object.fromEntries(h.items.map((item) => [item.itemId, item.usedAt]));
      } catch {
        // continuar sin bloquear el turno si falla consulta de historial
      }
    }

    const deck = createWordDeck({
      familyItems: dictionaries.family,
      generalItems: dictionaries.general,
      difficulty,
      familyRatioPct: wgSettings.familyRatioPct,
      historyByItemId,
    });

    if (deck.totalAvailable === 0) {
      setErrorMsg('No hay palabras en esta dificultad. Agrega palabras en Diccionarios antes de jugar.');
      return;
    }

    deckRef.current = deck;
    setErrorMsg(null);
    setCountdownResetKey((k) => k + 1);
    setPhase('COUNTDOWN_10S');
  };

  const handleScoreAction = useCallback(
    (kind: 'ok' | 'miss') => {
      if (phase !== 'PLAYING' || !currentDrawn || !deckRef.current) return;
      const now = performance.now();
      if (now - lastActionAtRef.current < wgSettings.debounceMs) {
        return;
      }
      lastActionAtRef.current = now;

      setPressedSide(kind);
      setCooling(true);
      window.setTimeout(() => setPressedSide(null), 260);
      window.setTimeout(() => setCooling(false), wgSettings.debounceMs);

      const finishedId = currentDrawn.item.id;
      setScoredItemIds((prev) => [...prev, finishedId]);

      if (kind === 'ok') {
        audioEngine.playCorrect();
        setTurnScore((s) => {
          const nextScore = s + 1;
          setAdjustedScore(nextScore);
          return nextScore;
        });
      } else {
        audioEngine.playSkip();
      }

      const nextWord = deckRef.current.next();
      if (nextWord) {
        setCurrentDrawn(nextWord);
        setWordAnimKey((k) => k + 1);
        if (nextWord.recycledFromTurn) {
          setRecycledNotice('Se agotó el mazo de esta dificultad y se reciclaron palabras antiguas sin frenar el reloj.');
        } else if (nextWord.recycledFrom24h) {
          setRecycledNotice('Se reutilizaron palabras vistas en las últimas 24 h al agotarse las frescas.');
        }
      }
    },
    [phase, currentDrawn, wgSettings.debounceMs],
  );

  // Escucha exclusiva en estado PLAYING (ignora event.repeat, modificadores y focos en inputs)
  useEffect(() => {
    if (phase !== 'PLAYING') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;

      const lower = e.key.toLowerCase();
      if (e.code === 'KeyX' || lower === 'x' || e.code === 'ArrowLeft') {
        e.preventDefault();
        handleScoreAction('miss');
      } else if (e.code === 'KeyB' || lower === 'b' || e.code === 'ArrowRight') {
        e.preventDefault();
        handleScoreAction('ok');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [phase, handleScoreAction]);

  const handleSaveScore = async () => {
    setSavingScore(true);
    setErrorMsg(null);
    try {
      await api.saveWordGuessScore({
        playerName: playerName.trim(),
        difficulty,
        score: adjustedScore,
      });
      if (wgSettings.noRepeat24h && scoredItemIds.length > 0) {
        await api.markWordGuessHistory(scoredItemIds);
      }
      setPlayerName('');
      setPhase('SETUP');
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'No se pudo guardar el puntaje.');
    } finally {
      setSavingScore(false);
    }
  };

  const availableInDiff = dictionaries
    ? dictionaries.general.filter((i) => i.difficulty === difficulty).length +
      dictionaries.family.filter((i) => i.difficulty === difficulty).length
    : 0;

  if (phase === 'COUNTDOWN_10S') {
    const secs = Math.ceil(countdownRemainingMs / 1000);
    return (
      <div
        className="panel"
        style={{
          flex: 1,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          textAlign: 'center',
          gap: 20,
          minHeight: 420,
        }}
      >
        <div style={{ fontSize: 18, color: 'var(--gold)', fontWeight: 700 }}>
          Turno de {playerName.trim()} • {resolvedDurationSec} s
        </div>
        <h1 style={{ margin: 0, fontSize: 'clamp(48px, 8vw, 96px)', color: 'var(--gold-bright)' }}>
          ¡Dale vuelta!
        </h1>
        <p style={{ margin: 0, fontSize: 22, color: 'var(--muted)' }}>
          Quien adivina se coloca de espaldas a la pantalla
        </p>
        <div
          key={secs}
          className="pop-4b"
          style={{ fontSize: 'clamp(72px, 13vw, 140px)', fontWeight: 900, color: 'var(--ink)', lineHeight: 1 }}
        >
          {secs}
        </div>
        <div style={{ display: 'flex', gap: 14, marginTop: 10 }}>
          <button
            type="button"
            className="btn btn-gold btn-lg"
            data-no-click-sound="true"
            onClick={(e) => {
              e.currentTarget.blur();
              beginPlaying();
            }}
          >
            ¡Empezar ya!
          </button>
          <button type="button" className="btn" onClick={() => setPhase('SETUP')}>
            Cancelar
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'PLAYING' && currentDrawn) {
    const totalMs = resolvedDurationSec * 1000;
    const pct = Math.max(0, Math.min(100, (playRemainingMs / totalMs) * 100));
    const urgent = playRemainingMs <= 10_000;

    return (
      <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
        <div className="wg-hud">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <strong style={{ fontSize: 22, color: 'var(--gold-bright)' }}>{playerName.trim()}</strong>
            <span className={`diff-pill ${difficulty}`}>
              {difficulty === 'nino' ? 'Niño' : 'Adulto'}
            </span>
          </div>
          <div className={`wg-clock ${urgent ? 'urgent' : ''}`}>{formatClock(playRemainingMs)}</div>
          <div style={{ fontSize: 24, fontWeight: 800, color: 'var(--ok)' }}>Aciertos: {turnScore}</div>
        </div>

        <div className="wg-timer-bar-wrap" aria-hidden="true">
          <div className={`wg-timer-bar-fill ${urgent ? 'urgent' : ''}`} style={{ width: `${pct}%` }} />
        </div>

        <div className="wg-arena">
          <button
            type="button"
            data-no-click-sound="true"
            className={`wg-banner miss anim-1c ${pressedSide === 'miss' ? 'pressed' : ''} ${cooling ? 'cooling' : ''}`}
            onClick={(e) => {
              e.currentTarget.blur();
              handleScoreAction('miss');
            }}
          >
            <span className="keycap-badge">X</span>
            <span>PASAR</span>
            <span style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 600 }}>Tecla X o ←</span>
          </button>

          <div className="wg-word-card">
            <div key={`ring-${wordAnimKey}`} className="ring-4b pulse" aria-hidden="true" />
            <span style={{ fontSize: 13, color: 'var(--gold)', letterSpacing: '0.08em', textTransform: 'uppercase', fontWeight: 700 }}>
              {currentDrawn.source === 'family' ? '★ Frase familiar' : 'Diccionario general'}
            </span>
            <h2
              key={`word-${wordAnimKey}`}
              className={`word-text pop-4b ${fitClassForText(currentDrawn.item.text)}`}
            >
              {currentDrawn.item.text}
            </h2>
          </div>

          <button
            type="button"
            data-no-click-sound="true"
            className={`wg-banner ok anim-1c ${pressedSide === 'ok' ? 'pressed' : ''} ${cooling ? 'cooling' : ''}`}
            onClick={(e) => {
              e.currentTarget.blur();
              handleScoreAction('ok');
            }}
          >
            <span className="keycap-badge">B</span>
            <span>¡BIEN!</span>
            <span style={{ fontSize: 13, color: 'var(--muted)', fontWeight: 600 }}>Tecla B o →</span>
          </button>
        </div>
      </div>
    );
  }

  if (phase === 'SUMMARY') {
    return (
      <div
        className="panel"
        style={{
          maxWidth: 640,
          width: '100%',
          margin: '0 auto',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
        }}
      >
        <h1 style={{ margin: 0, color: 'var(--gold-bright)', fontSize: 40 }}>¡Tiempo terminado!</h1>
        <p style={{ margin: 0, fontSize: 20, color: 'var(--muted)' }}>
          Turno de <strong style={{ color: 'var(--ink)' }}>{playerName.trim()}</strong> (
          {difficulty === 'nino' ? 'Niño' : 'Adulto'})
        </p>

        {recycledNotice && (
          <div className="alert-banner info" style={{ marginBottom: 0 }}>
            <span>{recycledNotice}</span>
          </div>
        )}

        {errorMsg && (
          <div className="alert-banner error" style={{ marginBottom: 0 }}>
            <span>{errorMsg}</span>
          </div>
        )}

        <div style={{ background: '#0c0e17', borderRadius: 18, padding: 24, border: '1px solid var(--gold-dim)' }}>
          <div style={{ fontSize: 15, color: 'var(--muted)', marginBottom: 8 }}>
            Puntaje final (puedes corregirlo antes de guardar)
          </div>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 22 }}>
            <button
              type="button"
              className="btn btn-lg"
              disabled={adjustedScore <= 0}
              onClick={() => setAdjustedScore((s) => Math.max(0, s - 1))}
            >
              −1
            </button>
            <div style={{ fontSize: 72, fontWeight: 900, color: 'var(--gold-bright)', minWidth: 110 }}>
              {adjustedScore}
            </div>
            <button
              type="button"
              className="btn btn-lg"
              onClick={() => setAdjustedScore((s) => s + 1)}
            >
              +1
            </button>
          </div>
          {adjustedScore !== turnScore && (
            <div style={{ marginTop: 8, fontSize: 13, color: 'var(--gold)' }}>
              Puntaje original del turno: {turnScore}
            </div>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 14, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn"
            disabled={savingScore}
            onClick={() => {
              setPhase('SETUP');
              setErrorMsg(null);
            }}
          >
            Descartar sin guardar
          </button>
          <button
            type="button"
            className="btn btn-gold btn-lg"
            disabled={savingScore}
            onClick={() => void handleSaveScore()}
          >
            {savingScore ? 'Guardando...' : 'Guardar puntaje'}
          </button>
        </div>
      </div>
    );
  }

  // SETUP
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div>
        <h1 style={{ margin: 0, color: 'var(--gold-bright)', fontSize: 32 }}>Adivina la palabra</h1>
        <p style={{ margin: '4px 0 0', color: 'var(--muted)' }}>
          Quien adivina se coloca de espaldas a la pantalla tras el aviso de {wgSettings.countdownSec} segundos. El operador marca <strong>X</strong> (Pasar) o <strong>B</strong> (¡Bien!).
        </p>
      </div>

      {errorMsg && (
        <div className="alert-banner error">
          <span>{errorMsg}</span>
          <button type="button" className="btn" onClick={() => void loadData()}>
            Reintentar
          </button>
        </div>
      )}

      <div className="wg-setup-grid">
        <form className="panel" onSubmit={(e) => void handleStartSetup(e)} style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          <h2 style={{ margin: 0, fontSize: 20, color: 'var(--gold)' }}>Nuevo turno</h2>

          <div>
            <label htmlFor="playerNameInput" style={{ display: 'block', fontSize: 15, marginBottom: 8 }}>
              Nombre del jugador
            </label>
            <input
              id="playerNameInput"
              className="text-input"
              placeholder="Ej. Mateo, Tía Lupita..."
              maxLength={60}
              value={playerName}
              onChange={(e) => setPlayerName(e.target.value)}
              autoFocus
            />
          </div>

          <div>
            <div style={{ fontSize: 15, marginBottom: 8 }}>Modo del turno</div>
            <SegmentedDifficulty
              value={difficulty}
              easyBonusSec={wgSettings.easyBonusSec}
              onChange={setDifficulty}
            />
          </div>

          <div
            style={{
              background: '#0c0e17',
              borderRadius: 12,
              padding: 14,
              border: '1px solid rgba(255,255,255,0.08)',
              display: 'flex',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 10,
              fontSize: 15,
            }}
          >
            <span>
              Tiempo:{' '}
              <strong style={{ color: 'var(--gold-bright)' }}>
                {resolvedDurationSec} s
                {difficulty === 'nino' && wgSettings.easyBonusSec > 0
                  ? ` (${wgSettings.baseDurationSec}s + ${wgSettings.easyBonusSec}s)`
                  : ''}
              </strong>
            </span>
            <span>
              Disponibles: <strong style={{ color: availableInDiff > 0 ? 'var(--ok)' : 'var(--miss)' }}>{availableInDiff}</strong>
            </span>
          </div>

          <button type="submit" className="btn btn-gold btn-lg" disabled={!dictionaries || availableInDiff === 0}>
            ¡Listo para jugar!
          </button>
        </form>

        <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: 20, color: 'var(--gold)' }}>Tabla de puntajes</h2>
          <div className="scroll-list">
            <table className="data-table">
              <thead>
                <tr>
                  <th>#</th>
                  <th>Jugador</th>
                  <th>Modo</th>
                  <th>Puntos</th>
                  <th>Sesión</th>
                </tr>
              </thead>
              <tbody>
                {scores.map((row, idx) => (
                  <tr key={row.id}>
                    <td style={{ color: idx < 3 ? 'var(--gold-bright)' : 'var(--muted)', fontWeight: 800 }}>
                      {idx + 1}
                    </td>
                    <td style={{ fontWeight: 700 }}>{row.playerName}</td>
                    <td>
                      <span className={`diff-pill ${row.difficulty}`}>
                        {row.difficulty === 'nino' ? 'Niño' : 'Adulto'}
                      </span>
                    </td>
                    <td style={{ fontWeight: 900, color: 'var(--gold-bright)', fontSize: 18 }}>{row.score}</td>
                    <td style={{ fontSize: 13, color: 'var(--muted)' }}>{formatSessionDate(row.recordedAt)}</td>
                  </tr>
                ))}
                {scores.length === 0 && (
                  <tr>
                    <td colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)', padding: 24 }}>
                      Aún no hay puntajes registrados en esta sesión.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
