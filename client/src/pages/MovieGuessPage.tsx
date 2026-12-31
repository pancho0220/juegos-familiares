import { useCallback, useEffect, useState } from 'react';
import type {
  DictionaryItem,
  Difficulty,
  MovieActiveState,
  MovieTeam,
  SettingsFile,
} from '@shared/types';
import { api, ApiError } from '../api/client';
import { audioEngine } from '../engines/audioEngine';
import {
  advanceMovieTurn,
  createInitialMovieRound,
  pickMovieForTurn,
  sanitizeRestoredMovieState,
} from '../engines/movieRoundEngine';
import { useUnsavedGuard } from '../hooks/useUnsavedGuard';
import { useWallClockTimer } from '../hooks/useWallClockTimer';
import { ConfirmModal } from '../components/ConfirmModal';
import { SegmentedDifficulty } from '../components/SegmentedDifficulty';

interface MovieGuessPageProps {
  settings: SettingsFile;
  onActiveChange: (active: boolean) => void;
  onCelebration: () => void;
}

function fitClassForText(text: string): string {
  const len = text.length;
  if (len <= 14) return 'fit-xl';
  if (len <= 26) return 'fit-lg';
  if (len <= 42) return 'fit-md';
  return 'fit-sm';
}

export function MovieGuessPage({ settings, onActiveChange, onCelebration }: MovieGuessPageProps) {
  const mgSettings = settings.movieGuess;

  const [movies, setMovies] = useState<DictionaryItem[]>([]);
  const [round, setRound] = useState<MovieActiveState | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  // Setup de ronda nueva
  const [setupTeams, setSetupTeams] = useState<string[]>(['Equipo 1', 'Equipo 2']);
  const [setupAttempts, setSetupAttempts] = useState<number>(mgSettings.defaultAttempts);

  // Transición 3C (destello boleto VIP) y ventana de 1 min (máx. 2 cambios por turno)
  const MAX_SWAPS_PER_TURN = 2;
  const [sweepKey, setSweepKey] = useState(0);
  const [swapTimerKey, setSwapTimerKey] = useState(0);
  const [swapWindowExpired, setSwapWindowExpired] = useState(false);
  const [swapsUsedThisTurn, setSwapsUsedThisTurn] = useState(0);

  // Edición manual de marcador de equipos y cambio rápido de modo
  const [editingScores, setEditingScores] = useState(false);
  const [editedTeams, setEditedTeams] = useState<MovieTeam[]>([]);
  const [editingMode, setEditingMode] = useState(false);
  const [confirmNewRound, setConfirmNewRound] = useState(false);

  const isActive = round !== null && round.status !== 'ROUND_COMPLETE';
  useUnsavedGuard(isActive);

  useEffect(() => {
    onActiveChange(isActive);
    return () => onActiveChange(false);
  }, [isActive, onActiveChange]);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const [dictRes, activeRes] = await Promise.all([api.getDictionaries(), api.getActiveState()]);
      setMovies(dictRes.dictionaries.movies);
      if (activeRes.movieGuess) {
        const safe = sanitizeRestoredMovieState(activeRes.movieGuess);
        setRound(safe);
        if (safe.status !== activeRes.movieGuess.status) {
          void api.saveMovieActiveState(safe, false);
        }
      }
      setErrorMsg(null);
    } catch (err) {
      setErrorMsg(err instanceof ApiError ? err.message : 'No se pudieron cargar los datos del juego.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  // Temporizador de 1 minuto (configurable) SOLO para habilitar/bloquear el botón "Cambiar película"
  const swapRemainingMs = useWallClockTimer({
    running: round?.status === 'REVEALED' && !swapWindowExpired,
    durationMs: mgSettings.swapWindowSec * 1000,
    resetKey: swapTimerKey,
    onExpire: () => setSwapWindowExpired(true),
  });

  const persistRound = (next: MovieActiveState, syncScores = false) => {
    setRound(next);
    void api.saveMovieActiveState(next, syncScores).catch((err) => {
      setErrorMsg(err instanceof ApiError ? err.message : 'No se pudo guardar el progreso de la ronda.');
    });
  };

  const handleStartRound = (e: React.FormEvent) => {
    e.preventDefault();
    audioEngine.unlock();
    if (movies.length === 0) {
      setErrorMsg('No hay películas en el diccionario. Agrega películas en Diccionarios antes de iniciar.');
      return;
    }
    const cleanTeams = setupTeams.map((t, idx) => t.trim() || `Equipo ${idx + 1}`);
    const initial = createInitialMovieRound(cleanTeams, setupAttempts, mgSettings.defaultDifficulty);
    setFallbackNotice(null);
    setEditingScores(false);
    persistRound(initial, true);
  };

  const handlePrepareMovie = () => {
    if (!round) return;
    audioEngine.unlock();
    const picked = pickMovieForTurn(movies, round.currentDifficulty, round.usedMovieIds);
    if (!picked) {
      setErrorMsg('Se agotaron todas las películas disponibles para esta ronda.');
      return;
    }
    setFallbackNotice(
      picked.usedFallbackMode
        ? 'Se agotaron las películas del modo elegido en esta ronda; se tomó una del otro modo sin repetir.'
        : null,
    );
    setErrorMsg(null);
    setEditingMode(false);
    setSwapWindowExpired(false);
    setSwapsUsedThisTurn(0);
    persistRound({
      ...round,
      status: 'HIDDEN',
      currentMovieId: picked.movie.id,
      usedMovieIds: [...round.usedMovieIds, picked.movie.id],
    });
  };

  const handleChangeTurnMode = (nextMode: Difficulty) => {
    if (!round) return;
    setEditingMode(false);
    if (nextMode === round.currentDifficulty) return;

    // Si aún está en HIDDEN, nadie vio la película actual -> devolverla al mazo sin desperdiciarla
    const baseUsedIds =
      round.status === 'HIDDEN' && round.currentMovieId
        ? round.usedMovieIds.filter((id) => id !== round.currentMovieId)
        : round.usedMovieIds;

    const picked = pickMovieForTurn(movies, nextMode, baseUsedIds);
    if (!picked) {
      setErrorMsg('No quedan películas disponibles sin usar para cambiar de modo.');
      return;
    }

    setFallbackNotice(
      picked.usedFallbackMode
        ? 'Se agotaron las películas del modo elegido en esta ronda; se tomó una del otro modo sin repetir.'
        : null,
    );
    setErrorMsg(null);

    if (round.status === 'REVEALED') {
      setSweepKey((k) => k + 1);
      setSwapWindowExpired(false);
      setSwapTimerKey((k) => k + 1);
    }

    persistRound({
      ...round,
      currentDifficulty: nextMode,
      currentMovieId: picked.movie.id,
      usedMovieIds: [...baseUsedIds, picked.movie.id],
    });
  };

  const handleRevealToPlayer1 = () => {
    if (!round) return;
    audioEngine.unlock();
    setEditingMode(false);
    setSweepKey((k) => k + 1);
    setSwapWindowExpired(false);
    setSwapTimerKey((k) => k + 1);
    persistRound({ ...round, status: 'REVEALED' });
  };

  const handleSwapMovie = () => {
    if (!round || round.status !== 'REVEALED' || swapWindowExpired || swapsUsedThisTurn >= MAX_SWAPS_PER_TURN) return;
    const picked = pickMovieForTurn(movies, round.currentDifficulty, round.usedMovieIds);
    if (!picked) {
      setErrorMsg('Ya no quedan más películas sin usar en esta ronda.');
      return;
    }
    setFallbackNotice(
      picked.usedFallbackMode
        ? 'Se agotaron las películas del modo elegido; se cambió por una del otro modo sin repetir.'
        : null,
    );
    setSweepKey((k) => k + 1);
    setSwapWindowExpired(false);
    setSwapTimerKey((k) => k + 1);
    setSwapsUsedThisTurn((c) => c + 1);
    persistRound({
      ...round,
      currentMovieId: picked.movie.id,
      usedMovieIds: [...round.usedMovieIds, picked.movie.id],
    });
  };

  const handleHideForActing = () => {
    if (!round) return;
    setSweepKey((k) => k + 1);
    persistRound({ ...round, status: 'ACTING_HIDDEN' });
  };

  const handleShowAnswer = () => {
    if (!round) return;
    setSweepKey((k) => k + 1);
    persistRound({ ...round, status: 'ANSWER_AWARD' });
  };

  const handleAward = (guessed: boolean) => {
    if (!round) return;
    if (guessed) {
      audioEngine.playCorrect();
      onCelebration();
    } else {
      audioEngine.playSkip();
    }
    const next = advanceMovieTurn(round, guessed);
    const isEnd = next.status === 'ROUND_COMPLETE';
    if (isEnd) {
      onCelebration();
    }
    setFallbackNotice(null);
    persistRound(next, isEnd || guessed);
  };

  const handleResetRound = async () => {
    setConfirmNewRound(false);
    setRound(null);
    setEditingScores(false);
    setFallbackNotice(null);
    try {
      await api.clearActiveState('movie-guess');
    } catch {
      // ignore
    }
  };

  const openScoreEditor = () => {
    if (!round) return;
    setEditedTeams(round.teams.map((t) => ({ ...t })));
    setEditingScores(true);
  };

  const saveEditedScores = () => {
    if (!round) return;
    const next: MovieActiveState = {
      ...round,
      teams: editedTeams.map((t) => ({ ...t, score: Math.max(0, t.score) })),
    };
    setEditingScores(false);
    persistRound(next, true);
  };

  const currentMovie = round?.currentMovieId
    ? movies.find((m) => m.id === round.currentMovieId) ?? null
    : null;
  const remainingUnusedMovies = round ? movies.length - round.usedMovieIds.length : movies.length;

  if (loading) {
    return (
      <div className="panel" style={{ textAlign: 'center', padding: 40, color: 'var(--muted)' }}>
        Cargando Adivina la película...
      </div>
    );
  }

  // Pantalla de Setup de nueva ronda
  if (!round) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <div>
          <h1 style={{ margin: 0, color: 'var(--gold-bright)', fontSize: 32 }}>Adivina la película</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--muted)' }}>
            Mímica en cadena tipo teléfono descompuesto (sin reloj de actuación). El modo Niño o Adulto se elige antes de cada turno.
          </p>
        </div>

        {errorMsg && (
          <div className="alert-banner error">
            <span>{errorMsg}</span>
            <button type="button" className="btn" onClick={() => void loadInitial()}>
              Reintentar
            </button>
          </div>
        )}

        <form className="panel" onSubmit={handleStartRound} style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: 20, color: 'var(--gold)' }}>
              Equipos ({setupTeams.length} de 10)
            </h2>
            <button
              type="button"
              className="btn"
              disabled={setupTeams.length >= 10}
              onClick={() => setSetupTeams((prev) => [...prev, `Equipo ${prev.length + 1}`])}
            >
              + Agregar equipo
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
            {setupTeams.map((name, idx) => (
              <div key={idx} style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                <input
                  className="text-input"
                  style={{ fontSize: 16, padding: '10px 12px' }}
                  maxLength={40}
                  value={name}
                  placeholder={`Equipo ${idx + 1}`}
                  onChange={(e) => {
                    const copy = [...setupTeams];
                    copy[idx] = e.target.value;
                    setSetupTeams(copy);
                  }}
                />
                {setupTeams.length > 2 && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    aria-label={`Quitar equipo ${idx + 1}`}
                    onClick={() => setSetupTeams((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>

          <div style={{ maxWidth: 420 }}>
            <div className="slider-2a">
              <div className="slider-2a-head">
                <span>Intentos por equipo en esta ronda</span>
                <span className="slider-2a-badge">
                  {setupAttempts} {setupAttempts === 1 ? 'intento' : 'intentos'} ({setupTeams.length * setupAttempts} películas)
                </span>
              </div>
              <input
                type="range"
                className="range-gold"
                min={1}
                max={10}
                step={1}
                value={setupAttempts}
                onChange={(e) => setSetupAttempts(Number(e.target.value))}
              />
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
            <span style={{ color: 'var(--muted)', fontSize: 14 }}>
              Películas disponibles en catálogo:{' '}
              <strong style={{ color: 'var(--gold-bright)' }}>{movies.length}</strong> (
              {movies.filter((m) => m.difficulty === 'nino').length} Niño /{' '}
              {movies.filter((m) => m.difficulty === 'adulto').length} Adulto)
            </span>
            <button type="submit" className="btn btn-gold btn-lg" disabled={movies.length === 0}>
              ¡Iniciar ronda!
            </button>
          </div>
        </form>
      </div>
    );
  }

  const activeTeam = round.teams[round.currentTeamIdx] ?? round.teams[0];
  const sortedStandings = [...round.teams].sort((a, b) => b.score - a.score);
  const topScore = sortedStandings[0]?.score ?? 0;
  const winners = sortedStandings.filter((t) => t.score === topScore && topScore > 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, color: 'var(--gold-bright)', fontSize: 28 }}>Adivina la película</h1>
          <div style={{ color: 'var(--muted)', fontSize: 15 }}>
            {round.status === 'ROUND_COMPLETE'
              ? 'Ronda completada'
              : `Turno de ${activeTeam.teamName} • Intento ${round.currentAttempt} de ${round.attemptsPerTeam} • Sin repetir (${remainingUnusedMovies} restantes)`}
          </div>
        </div>
        <button type="button" className="btn btn-danger" onClick={() => setConfirmNewRound(true)}>
          Nueva ronda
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

      {fallbackNotice && (
        <div className="alert-banner info">
          <span>{fallbackNotice}</span>
        </div>
      )}

      <div className="wg-setup-grid">
        {/* Escenario principal del turno */}
        <section
          className="panel"
          style={{
            minHeight: 380,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'center',
            alignItems: 'center',
            textAlign: 'center',
            gap: 20,
          }}
        >
          {round.status === 'TURN_SETUP' && (
            <>
              <span className="tile-badge">
                Intento {round.currentAttempt} de {round.attemptsPerTeam}
              </span>
              <h2 style={{ margin: 0, fontSize: 'clamp(30px, 4.5vw, 48px)', color: 'var(--gold-bright)' }}>
                Turno: {activeTeam.teamName}
              </h2>
              <p style={{ margin: 0, color: 'var(--muted)', fontSize: 16, maxWidth: 480 }}>
                Elige el modo según quien vaya a actuar primero en este turno.
              </p>
              <div style={{ width: '100%', maxWidth: 360 }}>
                <SegmentedDifficulty
                  value={round.currentDifficulty}
                  onChange={(diff: Difficulty) => persistRound({ ...round, currentDifficulty: diff })}
                />
              </div>
              <button type="button" className="btn btn-gold btn-lg" onClick={handlePrepareMovie}>
                Preparar película
              </button>
            </>
          )}

          {round.status === 'HIDDEN' && (
            <div
              key={`hidden-${sweepKey}`}
              className="shutter-3c"
              style={{
                width: '100%',
                borderRadius: 20,
                border: '2px solid var(--gold)',
                background: 'linear-gradient(145deg, #1b1f33, #0e101a)',
                padding: '44px 24px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 16,
              }}
            >
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span className={`diff-pill ${round.currentDifficulty}`}>
                  Modo {round.currentDifficulty === 'nino' ? 'Niño' : 'Adulto'}
                </span>
                <button
                  type="button"
                  className="btn"
                  title="Editar modo"
                  aria-label="Editar modo"
                  style={{ padding: '4px 8px', borderRadius: 999, lineHeight: 1 }}
                  onClick={() => setEditingMode((v) => !v)}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                  </svg>
                </button>
              </div>
              {editingMode && (
                <div style={{ width: '100%', maxWidth: 320 }}>
                  <SegmentedDifficulty value={round.currentDifficulty} onChange={handleChangeTurnMode} />
                </div>
              )}
              <h2 style={{ margin: 0, fontSize: 'clamp(28px, 4vw, 42px)', color: 'var(--gold-bright)' }}>
                🎬 Película lista
              </h2>
              <p style={{ margin: 0, fontSize: 20, color: 'var(--ink)' }}>
                ¡Que todo el equipo se voltee! Solo mira <strong>Jugador 1</strong> de {activeTeam.teamName}.
              </p>
              <button type="button" className="btn btn-gold btn-lg" onClick={handleRevealToPlayer1}>
                Revelar película a Jugador 1
              </button>
            </div>
          )}

          {round.status === 'REVEALED' && currentMovie && (
            <div
              key={`rev-${sweepKey}`}
              className="shutter-3c sweeping"
              style={{
                width: '100%',
                borderRadius: 20,
                border: '2px solid var(--gold-bright)',
                background: 'var(--card-solid)',
                padding: '40px 24px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 20,
              }}
            >
              <div className="shutter-3c-sweep" aria-hidden="true" />
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                <span className={`diff-pill ${currentMovie.difficulty}`}>
                  Modo {currentMovie.difficulty === 'nino' ? 'Niño' : 'Adulto'}
                </span>
                <button
                  type="button"
                  className="btn"
                  title="Cambiar modo y sortear otra película"
                  aria-label="Editar modo"
                  disabled={swapWindowExpired || remainingUnusedMovies <= 0}
                  style={{ padding: '4px 8px', borderRadius: 999, lineHeight: 1 }}
                  onClick={() => setEditingMode((v) => !v)}
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d="M12 20h9" />
                    <path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z" />
                  </svg>
                </button>
              </div>
              {editingMode && !swapWindowExpired && (
                <div style={{ width: '100%', maxWidth: 320 }}>
                  <SegmentedDifficulty value={round.currentDifficulty} onChange={handleChangeTurnMode} />
                </div>
              )}
              <h2 className={`word-text pop-4b ${fitClassForText(currentMovie.text)}`}>
                {currentMovie.text}
              </h2>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button
                  type="button"
                  className="btn"
                  disabled={swapWindowExpired || swapsUsedThisTurn >= MAX_SWAPS_PER_TURN || remainingUnusedMovies <= 0}
                  onClick={handleSwapMovie}
                >
                  {swapsUsedThisTurn >= MAX_SWAPS_PER_TURN
                    ? 'Cambios del turno agotados (2/2)'
                    : swapWindowExpired
                      ? 'Tiempo para cambiar agotado'
                      : `Cambiar película (${MAX_SWAPS_PER_TURN - swapsUsedThisTurn} rest. • ${Math.ceil(swapRemainingMs / 1000)} s)`}
                </button>
                <button type="button" className="btn btn-gold btn-lg" onClick={handleHideForActing}>
                  Ocultar y empezar actuación
                </button>
              </div>
            </div>
          )}

          {round.status === 'ACTING_HIDDEN' && (
            <div
              key={`act-${sweepKey}`}
              className="shutter-3c sweeping"
              style={{
                width: '100%',
                borderRadius: 20,
                border: '2px solid var(--gold)',
                background: 'linear-gradient(145deg, #1b1f33, #0e101a)',
                padding: '44px 24px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 18,
              }}
            >
              <div className="shutter-3c-sweep" aria-hidden="true" />
              <h2 style={{ margin: 0, fontSize: 'clamp(30px, 4.5vw, 48px)', color: 'var(--gold-bright)' }}>
                🎭 ¡A actuar!
              </h2>
              <span className="tile-badge">Sin emitir palabras ni sonidos</span>
              <p style={{ margin: 0, fontSize: 19, color: 'var(--muted)', maxWidth: 480 }}>
                Sin límite de tiempo. Cuando el último integrante de <strong style={{ color: 'var(--ink)' }}>{activeTeam.teamName}</strong> diga su respuesta, revela la película.
              </p>
              <button type="button" className="btn btn-gold btn-lg" onClick={handleShowAnswer}>
                Mostrar respuesta
              </button>
            </div>
          )}

          {round.status === 'ANSWER_AWARD' && currentMovie && (
            <div
              key={`ans-${sweepKey}`}
              className="shutter-3c sweeping"
              style={{
                width: '100%',
                borderRadius: 20,
                border: '2px solid var(--gold-bright)',
                background: 'var(--card-solid)',
                padding: '40px 24px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 22,
              }}
            >
              <div className="shutter-3c-sweep" aria-hidden="true" />
              <span style={{ color: 'var(--gold)', fontSize: 14, fontWeight: 700, textTransform: 'uppercase' }}>
                La película era:
              </span>
              <h2 className={`word-text pop-4b ${fitClassForText(currentMovie.text)}`}>
                {currentMovie.text}
              </h2>
              <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', justifyContent: 'center' }}>
                <button type="button" data-no-click-sound="true" className="btn btn-danger btn-lg" onClick={() => handleAward(false)}>
                  No adivinó (0)
                </button>
                <button type="button" data-no-click-sound="true" className="btn btn-gold btn-lg" onClick={() => handleAward(true)}>
                  ¡Adivinó! (+1 punto)
                </button>
              </div>
            </div>
          )}

          {round.status === 'ROUND_COMPLETE' && (
            <>
              <h2 style={{ margin: 0, fontSize: 'clamp(34px, 5vw, 56px)', color: 'var(--gold-bright)' }}>
                🏆 ¡Ronda terminada!
              </h2>
              <p style={{ margin: 0, fontSize: 22, color: 'var(--ink)' }}>
                {winners.length === 1
                  ? `Ganador: ${winners[0].teamName} con ${winners[0].score} puntos`
                  : winners.length > 1
                    ? `Empate en ${topScore} puntos: ${winners.map((w) => w.teamName).join(', ')}`
                    : 'Todos terminaron con 0 puntos'}
              </p>
              <button type="button" className="btn btn-gold btn-lg" onClick={() => void handleResetRound()}>
                Iniciar nueva ronda
              </button>
            </>
          )}
        </section>

        {/* Marcador de equipos con scroll y botón Editar */}
        <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: 20, color: 'var(--gold)' }}>Marcador por equipo</h2>
            {!editingScores ? (
              <button type="button" className="btn" onClick={openScoreEditor}>
                Editar
              </button>
            ) : (
              <div style={{ display: 'flex', gap: 8 }}>
                <button type="button" className="btn btn-gold" onClick={saveEditedScores}>
                  Guardar
                </button>
                <button type="button" className="btn" onClick={() => setEditingScores(false)}>
                  Cancelar
                </button>
              </div>
            )}
          </div>

          <div className="scroll-list">
            <table className="data-table">
              <thead>
                <tr>
                  <th>Equipo</th>
                  <th style={{ width: editingScores ? 160 : 90 }}>Puntos</th>
                </tr>
              </thead>
              <tbody>
                {(editingScores ? editedTeams : round.teams).map((team, idx) => {
                  const isTurn = !editingScores && round.status !== 'ROUND_COMPLETE' && idx === round.currentTeamIdx;
                  return (
                    <tr
                      key={team.id}
                      style={{
                        background: isTurn ? 'rgba(230, 190, 90, 0.14)' : 'transparent',
                      }}
                    >
                      <td style={{ fontWeight: isTurn ? 800 : 600 }}>
                        {isTurn ? '▶ ' : ''}
                        {team.teamName}
                      </td>
                      <td>
                        {editingScores ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '4px 10px' }}
                              disabled={team.score <= 0}
                              onClick={() =>
                                setEditedTeams((prev) =>
                                  prev.map((t) => (t.id === team.id ? { ...t, score: Math.max(0, t.score - 1) } : t)),
                                )
                              }
                            >
                              −
                            </button>
                            <strong style={{ minWidth: 28, textAlign: 'center', color: 'var(--gold-bright)' }}>
                              {team.score}
                            </strong>
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '4px 10px' }}
                              onClick={() =>
                                setEditedTeams((prev) =>
                                  prev.map((t) => (t.id === team.id ? { ...t, score: t.score + 1 } : t)),
                                )
                              }
                            >
                              +
                            </button>
                          </div>
                        ) : (
                          <strong style={{ fontSize: 22, color: 'var(--gold-bright)' }}>{team.score}</strong>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      <ConfirmModal
        open={confirmNewRound}
        title="¿Iniciar una nueva ronda?"
        message="Se reiniciará la ronda actual de Adivina la película y podrás volver a elegir equipos e intentos."
        confirmLabel="Sí, nueva ronda"
        onConfirm={() => void handleResetRound()}
        onCancel={() => setConfirmNewRound(false)}
      />
    </div>
  );
}
