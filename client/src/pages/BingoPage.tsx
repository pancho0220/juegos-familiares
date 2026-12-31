import { useCallback, useEffect, useRef, useState } from 'react';
import type { BingoActiveState, SettingsFile } from '@shared/types';
import { api, ApiError } from '../api/client';
import { audioEngine } from '../engines/audioEngine';
import {
  createInitialBingoState,
  drawNextBingoBall,
  getNextFiveBingoNumbers,
  sanitizeRestoredBingoState,
} from '../engines/bingoDeckEngine';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';
import { ConfirmModal } from '../components/ConfirmModal';

interface BingoPageProps {
  settings: SettingsFile;
  onActiveChange: (active: boolean) => void;
  onCelebration: () => void;
}

export function BingoPage({ settings, onActiveChange, onCelebration }: BingoPageProps) {
  const bingoSettings = settings.bingo;

  const [game, setGame] = useState<BingoActiveState | null>(null);
  const [loading, setLoading] = useState(true);
  const [setupMax, setSetupMax] = useState<number>(bingoSettings.defaultMaxNumber);
  const [setupInterval, setSetupInterval] = useState<number>(bingoSettings.defaultIntervalSec);
  const [ballAnimKey, setBallAnimKey] = useState(0);
  const [audioWarning, setAudioWarning] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);

  const gameRef = useRef<BingoActiveState | null>(null);
  const delayTimerRef = useRef<number | null>(null);
  const loopRunIdRef = useRef(0);

  gameRef.current = game;

  useUnsavedGuard(game !== null && (game.status === 'RUNNING' || game.status === 'PAUSED'));

  useEffect(() => {
    onActiveChange(game?.status === 'RUNNING');
    return () => onActiveChange(false);
  }, [game?.status, onActiveChange]);

  const cancelPendingLoop = useCallback(() => {
    loopRunIdRef.current += 1;
    if (delayTimerRef.current !== null) {
      window.clearTimeout(delayTimerRef.current);
      delayTimerRef.current = null;
    }
    audioEngine.stopBingoImmediate();
  }, []);

  // Limpieza estricta al desmontar pantalla
  useEffect(() => {
    return () => cancelPendingLoop();
  }, [cancelPendingLoop]);

  const persistBingo = useCallback((next: BingoActiveState) => {
    setGame(next);
    gameRef.current = next;
    void api.saveBingoActiveState(next).catch((err) => {
      setErrorMsg(err instanceof ApiError ? err.message : 'No se pudo guardar el tablero de Bingo.');
    });
  }, []);

  // Cargar partida activa al entrar (degradando RUNNING -> PAUSED para cumplir autoplay tras Cmd+R)
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const active = await api.getActiveState();
        if (!mounted) return;
        if (active.bingo) {
          const safe = sanitizeRestoredBingoState(active.bingo);
          setGame(safe);
          gameRef.current = safe;
          audioEngine.preloadNextFive(getNextFiveBingoNumbers(safe.deckOrder, safe.drawnNumbers.length));
          if (safe.status !== active.bingo.status) {
            void api.saveBingoActiveState(safe);
          }
        }
      } catch (err) {
        if (mounted) {
          setErrorMsg(err instanceof ApiError ? err.message : 'No se pudo consultar el estado de Bingo.');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, []);

  // Bucle encadenado: canta bola -> espera fin exacto del MP3 -> espera intervalSec -> siguiente bola
  const runDrawLoop = useCallback(
    async (runId: number) => {
      while (runId === loopRunIdRef.current) {
        const current = gameRef.current;
        if (!current || current.status !== 'RUNNING') return;

        const { nextState, drawnNumber } = drawNextBingoBall(current);
        if (drawnNumber === null) {
          persistBingo(nextState);
          onCelebration();
          return;
        }

        // Precargar los siguientes 5 números mientras suena el actual
        const upcoming = getNextFiveBingoNumbers(nextState.deckOrder, nextState.drawnNumbers.length);
        audioEngine.preloadNextFive(upcoming);

        persistBingo(nextState);
        setBallAnimKey((k) => k + 1);

        const playRes = await audioEngine.playBingoNumber(drawnNumber, true);
        if (playRes.aborted || runId !== loopRunIdRef.current) return;

        if (playRes.usedFallback) {
          setAudioWarning(
            `No se pudo reproducir el audio del número ${drawnNumber}. Se emitió tono de aviso; revisa los MP3s.`,
          );
        }

        if (nextState.status === 'FINISHED') {
          onCelebration();
          return;
        }

        // Esperar intervalo configurado DESPUÉS de que terminó la voz de DaliaNeural
        await new Promise<void>((resolve) => {
          delayTimerRef.current = window.setTimeout(() => {
            delayTimerRef.current = null;
            resolve();
          }, nextState.intervalSec * 1000);
        });
      }
    },
    [onCelebration, persistBingo],
  );

  const handleStartNew = (e: React.FormEvent) => {
    e.preventDefault();
    audioEngine.unlock();
    cancelPendingLoop();
    setAudioWarning(null);
    setErrorMsg(null);

    const fresh = createInitialBingoState(setupMax, setupInterval);
    audioEngine.preloadNextFive(getNextFiveBingoNumbers(fresh.deckOrder, 0));
    persistBingo(fresh);

    const runId = loopRunIdRef.current + 1;
    loopRunIdRef.current = runId;
    void runDrawLoop(runId);
  };

  const handlePause = () => {
    if (!game || game.status !== 'RUNNING') return;
    cancelPendingLoop();
    persistBingo({ ...game, status: 'PAUSED', updatedAt: Date.now() });
  };

  const handleResume = () => {
    if (!game || game.status !== 'PAUSED') return;
    audioEngine.unlock();
    const resumed: BingoActiveState = { ...game, status: 'RUNNING', updatedAt: Date.now() };
    audioEngine.preloadNextFive(getNextFiveBingoNumbers(resumed.deckOrder, resumed.drawnNumbers.length));
    persistBingo(resumed);

    const runId = loopRunIdRef.current + 1;
    loopRunIdRef.current = runId;
    void runDrawLoop(runId);
  };

  const handleReplayLast = () => {
    if (!game || (game.status !== 'PAUSED' && game.status !== 'FINISHED')) return;
    const last = game.drawnNumbers[game.drawnNumbers.length - 1];
    if (last === undefined) return;
    audioEngine.unlock();
    void audioEngine.playBingoNumber(last, false);
  };

  const handleConfirmReset = async () => {
    setConfirmReset(false);
    cancelPendingLoop();
    setGame(null);
    gameRef.current = null;
    setAudioWarning(null);
    try {
      await api.clearActiveState('bingo');
    } catch {
      // ignore
    }
  };

  if (loading) {
    return (
      <div className="panel" style={{ textAlign: 'center', padding: 40, color: 'var(--muted)' }}>
        Cargando Bingo...
      </div>
    );
  }

  // Pantalla inicial (IDLE)
  if (!game) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20, maxWidth: 680, width: '100%', margin: '0 auto' }}>
        <div>
          <h1 style={{ margin: 0, color: 'var(--gold-bright)', fontSize: 34 }}>Bingo 2027</h1>
          <p style={{ margin: '6px 0 0', color: 'var(--muted)', fontSize: 16 }}>
            Sorteo automático solo de números (sin letras B-I-N-G-O) con voz local <strong>es-MX-DaliaNeural</strong>.
          </p>
        </div>

        {errorMsg && (
          <div className="alert-banner error">
            <span>{errorMsg}</span>
          </div>
        )}

        <form className="panel" onSubmit={handleStartNew} style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 10 }}>
              Número máximo en los cartones: <strong style={{ color: 'var(--gold-bright)' }}>1 al {setupMax}</strong>
            </div>
            <div style={{ display: 'flex', gap: 10, marginBottom: 12, flexWrap: 'wrap' }}>
              {[75, 90, 100].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={`btn ${setupMax === preset ? 'btn-gold' : ''}`}
                  onClick={() => setSetupMax(preset)}
                >
                  1 – {preset}
                </button>
              ))}
            </div>
            <div className="slider-2a">
              <div className="slider-2a-head">
                <span>Personalizar rango máximo (10–100)</span>
                <span className="slider-2a-badge">{setupMax}</span>
              </div>
              <input
                type="range"
                className="range-gold"
                min={10}
                max={100}
                step={1}
                value={setupMax}
                onChange={(e) => setSetupMax(Number(e.target.value))}
              />
            </div>
          </div>

          <div className="slider-2a">
            <div className="slider-2a-head">
              <span>Pausa entre números (después de cantar cada número)</span>
              <span className="slider-2a-badge">{setupInterval} s</span>
            </div>
            <input
              type="range"
              className="range-gold"
              min={1}
              max={15}
              step={1}
              value={setupInterval}
              onChange={(e) => setSetupInterval(Number(e.target.value))}
            />
          </div>

          <div className="alert-banner info" style={{ marginBottom: 0 }}>
            <span>Números del 1 al {setupMax} — sin letras. Al pausar verás la cuadrícula completa para verificar cartones.</span>
          </div>

          <button type="submit" className="btn btn-gold btn-lg">
            ¡Iniciar Bingo!
          </button>
        </form>
      </div>
    );
  }

  const lastBall = game.drawnNumbers[game.drawnNumbers.length - 1] ?? null;
  const lastFive = [...game.drawnNumbers].slice(-5).reverse();
  const drawnSet = new Set(game.drawnNumbers);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
      {/* Encabezado de partida */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, color: 'var(--gold-bright)', fontSize: 28 }}>
            Bingo (1–{game.maxNumber})
          </h1>
          <div style={{ color: 'var(--muted)', fontSize: 15 }}>
            Cantados: <strong style={{ color: 'var(--ink)' }}>{game.drawnNumbers.length}</strong> de {game.maxNumber} • Pausa entre bolas: {game.intervalSec} s
          </div>
        </div>
        <button type="button" className="btn btn-danger" onClick={() => setConfirmReset(true)}>
          Nuevo juego
        </button>
      </div>

      {errorMsg && (
        <div className="alert-banner error">
          <span>{errorMsg}</span>
          <button type="button" className="btn" onClick={() => setErrorMsg(null)}>
            Cerrar
          </button>
        </div>
      )}

      {audioWarning && (
        <div className="alert-banner info">
          <span>{audioWarning}</span>
          <button type="button" className="btn" onClick={() => setAudioWarning(null)}>
            Cerrar
          </button>
        </div>
      )}

      {/* Bola principal + Controles */}
      <section
        className="panel"
        style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 20,
          padding: '28px 24px',
        }}
      >
        <div
          style={{
            position: 'relative',
            width: 'clamp(160px, 24vw, 240px)',
            height: 'clamp(160px, 24vw, 240px)',
            borderRadius: '50%',
            background: 'radial-gradient(circle at 30% 30%, #2b3052, #0e101c)',
            border: '5px solid var(--gold-bright)',
            boxShadow: '0 0 42px rgba(230, 190, 90, 0.3)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {lastBall !== null && <div key={`ring-${ballAnimKey}`} className="ring-4b pulse" aria-hidden="true" />}
          <span
            key={`ball-${ballAnimKey}`}
            className="pop-4b"
            style={{
              fontSize: 'clamp(74px, 12vw, 122px)',
              fontWeight: 900,
              color: 'var(--ink)',
              lineHeight: 1,
              fontVariantNumeric: 'tabular-nums',
            }}
          >
            {lastBall ?? '—'}
          </span>
        </div>

        {game.status === 'FINISHED' && (
          <div style={{ fontSize: 24, fontWeight: 900, color: 'var(--gold-bright)' }}>
            🎉 ¡Se cantaron todos los números!
          </div>
        )}

        {/* Franja persistente de Últimos 5 números */}
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 13, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
            Últimos 5 números
          </span>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', justifyContent: 'center' }}>
            {lastFive.map((num, idx) => (
              <span
                key={`${num}-${idx}`}
                style={{
                  minWidth: 52,
                  height: 52,
                  borderRadius: '50%',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: 22,
                  fontWeight: 900,
                  background: idx === 0 ? 'linear-gradient(135deg, #f6d365, #d4af37)' : '#1b1f33',
                  color: idx === 0 ? '#08090e' : 'var(--ink)',
                  border: '2px solid var(--gold)',
                }}
              >
                {num}
              </span>
            ))}
            {lastFive.length === 0 && <span style={{ color: 'var(--muted)' }}>Preparando primer número...</span>}
          </div>
        </div>

        {/* Controles principales (sin botón manual) */}
        <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', justifyContent: 'center', marginTop: 4 }}>
          {game.status === 'RUNNING' && (
            <button
              type="button"
              className="btn btn-gold btn-lg"
              style={{ minWidth: 240, fontSize: 22, padding: '16px 32px' }}
              onClick={handlePause}
            >
              ⏸ Pausar / Verificar Bingo
            </button>
          )}

          {game.status === 'PAUSED' && (
            <button
              type="button"
              className="btn btn-gold btn-lg"
              style={{ minWidth: 220, fontSize: 22, padding: '16px 32px' }}
              onClick={handleResume}
            >
              ▶ Reanudar sorteo
            </button>
          )}

          {(game.status === 'PAUSED' || game.status === 'FINISHED') && lastBall !== null && (
            <button
              type="button"
              data-no-click-sound="true"
              className="btn btn-lg"
              onClick={handleReplayLast}
            >
              🔊 Repetir último audio ({lastBall})
            </button>
          )}
        </div>
      </section>

      {/* Cuadrícula ordenada 1..maxNumber al pausar o finalizar */}
      {(game.status === 'PAUSED' || game.status === 'FINISHED') && (
        <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 20, color: 'var(--gold-bright)' }}>
              Tablero de verificación (1 al {game.maxNumber})
            </h2>
            <span style={{ fontSize: 14, color: 'var(--muted)' }}>
              Resaltados en dorado: {game.drawnNumbers.length} números cantados
            </span>
          </div>

          <div className="scroll-list" style={{ maxHeight: 460 }}>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(10, minmax(46px, 1fr))',
                gap: 8,
              }}
            >
              {Array.from({ length: game.maxNumber }, (_, idx) => {
                const n = idx + 1;
                const isDrawn = drawnSet.has(n);
                const isLatest = n === lastBall;
                return (
                  <div
                    key={n}
                    style={{
                      height: 48,
                      borderRadius: 10,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: 20,
                      fontWeight: isDrawn ? 900 : 600,
                      fontVariantNumeric: 'tabular-nums',
                      background: isLatest
                        ? 'linear-gradient(135deg, #ffe082, #d4af37)'
                        : isDrawn
                          ? 'rgba(230, 190, 90, 0.28)'
                          : '#0c0e17',
                      color: isLatest ? '#08090e' : isDrawn ? 'var(--ink)' : 'rgba(184, 173, 150, 0.35)',
                      border: isLatest
                        ? '2px solid #fff8e7'
                        : isDrawn
                          ? '2px solid var(--gold)'
                          : '1px solid rgba(255, 255, 255, 0.06)',
                    }}
                  >
                    {n}
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      )}

      <ConfirmModal
        open={confirmReset}
        title="¿Iniciar un nuevo juego de Bingo?"
        message="Se borrará el tablero actual de números cantados y podrás elegir un nuevo rango máximo y velocidad."
        confirmLabel="Sí, nuevo juego"
        onConfirm={() => void handleConfirmReset()}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}
