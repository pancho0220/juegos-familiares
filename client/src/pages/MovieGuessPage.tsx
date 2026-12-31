import { useCallback, useEffect, useRef, useState } from 'react';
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
  clampMemberCount,
  createInitialMovieRound,
  getRelayStepDurationSec,
  getRelayStepRole,
  getTeamMemberCount,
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

interface SetupTeamDraft {
  name: string;
  memberCount: number;
}

function fitClassForText(text: string): string {
  const len = text.length;
  if (len <= 14) return 'fit-xl';
  if (len <= 26) return 'fit-lg';
  if (len <= 42) return 'fit-md';
  return 'fit-sm';
}

function formatSecClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function MovieGuessPage({ settings, onActiveChange, onCelebration }: MovieGuessPageProps) {
  const mgSettings = settings.movieGuess;
  const defaultTeamSize = clampMemberCount(mgSettings.defaultTeamSize, 4);

  const [movies, setMovies] = useState<DictionaryItem[]>([]);
  const [round, setRound] = useState<MovieActiveState | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);

  // Setup de ronda nueva (nombre + integrantes por equipo)
  const [setupTeams, setSetupTeams] = useState<SetupTeamDraft[]>(() => [
    { name: 'Equipo 1', memberCount: defaultTeamSize },
    { name: 'Equipo 2', memberCount: defaultTeamSize },
  ]);
  const [setupAttempts, setSetupAttempts] = useState<number>(mgSettings.defaultAttempts);

  // Transición 3C (destello boleto VIP) y ventana de 1 min (máx. 2 cambios por turno)
  const MAX_SWAPS_PER_TURN = 2;
  const [sweepKey, setSweepKey] = useState(0);
  const [swapTimerKey, setSwapTimerKey] = useState(0);
  const [swapWindowExpired, setSwapWindowExpired] = useState(false);
  const [swapsUsedThisTurn, setSwapsUsedThisTurn] = useState(0);

  // Temporizador de relevos por persona (X / Y / Z s) + melodía M1-B progresiva
  const [relayPhase, setRelayPhase] = useState<'running' | 'paused_ready' | 'expired'>('paused_ready');
  const [relayTimerKey, setRelayTimerKey] = useState(0);
  const [melodyMuted, setMelodyMuted] = useState<boolean>(!mgSettings.melodyEnabled);

  // Edición manual de marcador/integrantes y cambio rápido de modo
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

  useEffect(() => {
    setMelodyMuted(!mgSettings.melodyEnabled);
  }, [mgSettings.melodyEnabled]);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    try {
      const [dictRes, activeRes] = await Promise.all([api.getDictionaries(), api.getActiveState()]);
      setMovies(dictRes.dictionaries.movies);
      if (activeRes.movieGuess) {
        const safe = sanitizeRestoredMovieState(activeRes.movieGuess, defaultTeamSize);
        setRound(safe);
        // Al restaurar tras Cmd+R en ACTING_HIDDEN, esperar clic para iniciar audio/timer
        setRelayPhase('paused_ready');
        setRelayTimerKey((k) => k + 1);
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
  }, [defaultTeamSize]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  // Detener melodía siempre al desmontar pantalla
  useEffect(() => {
    return () => audioEngine.stopRelayMelody();
  }, []);

  // Temporizador de 1 minuto (configurable) SOLO para habilitar/bloquear "Cambiar película"
  const swapRemainingMs = useWallClockTimer({
    running: round?.status === 'REVEALED' && !swapWindowExpired,
    durationMs: mgSettings.swapWindowSec * 1000,
    resetKey: swapTimerKey,
    onExpire: () => setSwapWindowExpired(true),
  });

  // Cálculo del relevo actual (Persona k de N -> X / Y / Z segundos)
  const activeTeamForTimer = round ? (round.teams[round.currentTeamIdx] ?? round.teams[0]) : undefined;
  const currentTotalMembers = getTeamMemberCount(activeTeamForTimer, defaultTeamSize);
  const currentRelayStep = Math.max(1, Math.min(currentTotalMembers, round?.relayStep ?? 1));
  const currentRelayRole = getRelayStepRole(currentRelayStep, currentTotalMembers);
  const currentStepDurationSec = getRelayStepDurationSec(currentRelayStep, currentTotalMembers, mgSettings);
  const currentStepDurationMs = currentStepDurationSec * 1000;

  const isRelayTimerRunning = round?.status === 'ACTING_HIDDEN' && relayPhase === 'running';

  const relayRemainingMs = useWallClockTimer({
    running: isRelayTimerRunning,
    durationMs: currentStepDurationMs,
    resetKey: relayTimerKey,
    onExpire: () => {
      audioEngine.stopRelayMelody();
      audioEngine.playTimeUp();
      setRelayPhase('expired');
    },
  });

  const relayRemainingRef = useRef(relayRemainingMs);
  relayRemainingRef.current = relayRemainingMs;

  // Sincronización exacta de la melodía M1-B con el temporizador de relevos
  useEffect(() => {
    if (isRelayTimerRunning && !melodyMuted) {
      audioEngine.startRelayMelody(() => relayRemainingRef.current);
      return () => audioEngine.stopRelayMelody();
    }
    audioEngine.stopRelayMelody();
    return undefined;
  }, [isRelayTimerRunning, melodyMuted, relayTimerKey]);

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
    const cleanTeams = setupTeams.map((t, idx) => ({
      teamName: t.name.trim() || `Equipo ${idx + 1}`,
      memberCount: clampMemberCount(t.memberCount, defaultTeamSize),
    }));
    const initial = createInitialMovieRound(
      cleanTeams,
      setupAttempts,
      mgSettings.defaultDifficulty,
      defaultTeamSize,
    );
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
      relayStep: 1,
      currentMovieId: picked.movie.id,
      usedMovieIds: [...round.usedMovieIds, picked.movie.id],
    });
  };

  const handleChangeTurnMode = (nextMode: Difficulty) => {
    if (!round) return;
    setEditingMode(false);
    if (nextMode === round.currentDifficulty) return;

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
    persistRound({ ...round, status: 'REVEALED', relayStep: 1 });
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
    audioEngine.unlock();
    setSweepKey((k) => k + 1);
    const firstDurationMs = getRelayStepDurationSec(1, currentTotalMembers, mgSettings) * 1000;
    relayRemainingRef.current = firstDurationMs;
    setRelayPhase('running');
    setRelayTimerKey((k) => k + 1);
    persistRound({ ...round, status: 'ACTING_HIDDEN', relayStep: 1 });
  };

  const handleStartCurrentStepTimer = () => {
    if (!round || round.status !== 'ACTING_HIDDEN') return;
    audioEngine.unlock();
    relayRemainingRef.current = currentStepDurationMs;
    setRelayPhase('running');
    setRelayTimerKey((k) => k + 1);
  };

  const handleNextRelayPerson = () => {
    if (!round || round.status !== 'ACTING_HIDDEN') return;
    audioEngine.unlock();
    audioEngine.stopRelayMelody();

    if (currentRelayStep >= currentTotalMembers) {
      handleShowAnswer();
      return;
    }

    const nextStep = currentRelayStep + 1;
    const nextDurationMs = getRelayStepDurationSec(nextStep, currentTotalMembers, mgSettings) * 1000;
    relayRemainingRef.current = nextDurationMs;
    setRelayPhase('running');
    setRelayTimerKey((k) => k + 1);
    persistRound({ ...round, relayStep: nextStep });
  };

  const handleShowAnswer = () => {
    if (!round) return;
    audioEngine.stopRelayMelody();
    setRelayPhase('paused_ready');
    setSweepKey((k) => k + 1);
    persistRound({ ...round, status: 'ANSWER_AWARD' });
  };

  const handleAward = (guessed: boolean) => {
    if (!round) return;
    audioEngine.stopRelayMelody();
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
    setRelayPhase('paused_ready');
    persistRound(next, isEnd || guessed);
  };

  const handleResetRound = async () => {
    audioEngine.stopRelayMelody();
    setConfirmNewRound(false);
    setRound(null);
    setEditingScores(false);
    setFallbackNotice(null);
    setRelayPhase('paused_ready');
    try {
      await api.clearActiveState('movie-guess');
    } catch {
      // ignore
    }
  };

  const openScoreEditor = () => {
    if (!round) return;
    setEditedTeams(
      round.teams.map((t) => ({
        ...t,
        memberCount: getTeamMemberCount(t, defaultTeamSize),
      })),
    );
    setEditingScores(true);
  };

  const saveEditedScores = () => {
    if (!round) return;
    const updatedTeams = editedTeams.map((t) => ({
      ...t,
      score: Math.max(0, t.score),
      memberCount: clampMemberCount(t.memberCount, defaultTeamSize),
    }));
    const updatedActiveTeam = updatedTeams[round.currentTeamIdx] ?? updatedTeams[0];
    const maxStep = getTeamMemberCount(updatedActiveTeam, defaultTeamSize);
    const next: MovieActiveState = {
      ...round,
      teams: updatedTeams,
      relayStep: Math.max(1, Math.min(maxStep, round.relayStep ?? 1)),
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
            Mímica en cadena con temporizador por relevo ({mgSettings.firstActorSec} s primero • {mgSettings.relayActorSec} s relevos • {mgSettings.finalGuessSec} s último). El modo Niño o Adulto se elige antes de cada turno.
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
            <div>
              <h2 style={{ margin: 0, fontSize: 20, color: 'var(--gold)' }}>
                Equipos e integrantes ({setupTeams.length} de 10)
              </h2>
              <span style={{ color: 'var(--muted)', fontSize: 13 }}>
                Indica cuántas personas participan en cada equipo (2 a 20) para llevar el reloj de cada relevo.
              </span>
            </div>
            <button
              type="button"
              className="btn"
              disabled={setupTeams.length >= 10}
              onClick={() =>
                setSetupTeams((prev) => [
                  ...prev,
                  { name: `Equipo ${prev.length + 1}`, memberCount: defaultTeamSize },
                ])
              }
            >
              + Agregar equipo
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(310px, 1fr))', gap: 12 }}>
            {setupTeams.map((team, idx) => (
              <div
                key={idx}
                style={{
                  display: 'flex',
                  gap: 8,
                  alignItems: 'center',
                  background: '#0c0e17',
                  border: '1px solid rgba(255,255,255,0.09)',
                  borderRadius: 12,
                  padding: '8px 10px',
                }}
              >
                <input
                  className="text-input"
                  style={{ fontSize: 16, padding: '8px 10px', flex: 1, minWidth: 110 }}
                  maxLength={40}
                  value={team.name}
                  placeholder={`Equipo ${idx + 1}`}
                  onChange={(e) => {
                    const copy = [...setupTeams];
                    copy[idx] = { ...copy[idx], name: e.target.value };
                    setSetupTeams(copy);
                  }}
                />
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }} title="Personas en este equipo">
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '6px 10px' }}
                    aria-label={`Menos personas en ${team.name}`}
                    disabled={team.memberCount <= 2}
                    onClick={() => {
                      const copy = [...setupTeams];
                      copy[idx] = { ...copy[idx], memberCount: clampMemberCount(team.memberCount - 1, defaultTeamSize) };
                      setSetupTeams(copy);
                    }}
                  >
                    −
                  </button>
                  <span
                    style={{
                      minWidth: 52,
                      textAlign: 'center',
                      fontSize: 14,
                      fontWeight: 700,
                      color: 'var(--gold-bright)',
                    }}
                  >
                    {team.memberCount} 👥
                  </span>
                  <button
                    type="button"
                    className="btn"
                    style={{ padding: '6px 10px' }}
                    aria-label={`Más personas en ${team.name}`}
                    disabled={team.memberCount >= 20}
                    onClick={() => {
                      const copy = [...setupTeams];
                      copy[idx] = { ...copy[idx], memberCount: clampMemberCount(team.memberCount + 1, defaultTeamSize) };
                      setSetupTeams(copy);
                    }}
                  >
                    +
                  </button>
                </div>
                {setupTeams.length > 2 && (
                  <button
                    type="button"
                    className="btn btn-danger"
                    style={{ padding: '6px 10px' }}
                    aria-label={`Quitar equipo ${idx + 1}`}
                    onClick={() => setSetupTeams((prev) => prev.filter((_, i) => i !== idx))}
                  >
                    ✕
                  </button>
                )}
              </div>
            ))}
          </div>

          <div style={{ maxWidth: 460 }}>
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
              Películas disponibles:{' '}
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

  const displayRelayMs =
    relayPhase === 'running'
      ? relayRemainingMs
      : relayPhase === 'expired'
        ? 0
        : currentStepDurationMs;
  const relayPct = currentStepDurationMs > 0 ? Math.max(0, Math.min(100, (displayRelayMs / currentStepDurationMs) * 100)) : 0;
  const isRelayUrgent = relayPhase === 'running' && displayRelayMs <= 5000 && displayRelayMs > 0;

  const roleLabel =
    currentRelayRole === 'first'
      ? `Persona 1 — Piensa y actúa (${mgSettings.firstActorSec} s)`
      : currentRelayRole === 'final'
        ? `Persona ${currentRelayStep} (Última) — ¡Adivina la película! (${mgSettings.finalGuessSec} s)`
        : `Persona ${currentRelayStep} — Relevo: pasa la mímica (${mgSettings.relayActorSec} s)`;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, color: 'var(--gold-bright)', fontSize: 28 }}>Adivina la película</h1>
          <div style={{ color: 'var(--muted)', fontSize: 15 }}>
            {round.status === 'ROUND_COMPLETE'
              ? 'Ronda completada'
              : `Turno de ${activeTeam.teamName} (${currentTotalMembers} personas) • Intento ${round.currentAttempt} de ${round.attemptsPerTeam} • Sin repetir (${remainingUnusedMovies} restantes)`}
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
            minHeight: 410,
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
                Intento {round.currentAttempt} de {round.attemptsPerTeam} • {currentTotalMembers} personas
              </span>
              <h2 style={{ margin: 0, fontSize: 'clamp(30px, 4.5vw, 48px)', color: 'var(--gold-bright)' }}>
                Turno: {activeTeam.teamName}
              </h2>
              <p style={{ margin: 0, color: 'var(--muted)', fontSize: 16, maxWidth: 500 }}>
                Elige el modo según quien vaya a actuar primero en este turno. Tiempos: {mgSettings.firstActorSec} s / {mgSettings.relayActorSec} s / {mgSettings.finalGuessSec} s.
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
                  Ocultar y empezar actuación ({mgSettings.firstActorSec} s)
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
                border: `2px solid ${isRelayUrgent || relayPhase === 'expired' ? 'var(--miss)' : 'var(--gold)'}`,
                background: 'linear-gradient(145deg, #1b1f33, #0e101a)',
                padding: '32px 24px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 16,
              }}
            >
              <div className="shutter-3c-sweep" aria-hidden="true" />

              {/* Encabezado de conteo: Van # / # + botón silencio melodía */}
              <div
                style={{
                  width: '100%',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
                <span
                  className="tile-badge"
                  style={{
                    fontSize: 16,
                    padding: '6px 14px',
                    background: 'rgba(230, 190, 90, 0.2)',
                    color: 'var(--gold-bright)',
                  }}
                >
                  Van {currentRelayStep} / {currentTotalMembers}
                </span>

                <span className="tile-badge">Sin emitir palabras ni sonidos</span>

                <button
                  type="button"
                  data-no-click-sound="true"
                  className="btn"
                  style={{ padding: '6px 12px', fontSize: 13 }}
                  onClick={() => setMelodyMuted((m) => !m)}
                >
                  {melodyMuted ? '🔇 Melodía silenciada' : '🎵 Melodía M1'}
                </button>
              </div>

              {/* Indicador visual de personas (1 .. N) */}
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }}>
                {Array.from({ length: currentTotalMembers }, (_, i) => {
                  const num = i + 1;
                  const done = num < currentRelayStep;
                  const current = num === currentRelayStep;
                  return (
                    <span
                      key={num}
                      style={{
                        width: 34,
                        height: 34,
                        borderRadius: '50%',
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 800,
                        fontSize: 14,
                        background: current
                          ? 'var(--gold-bright)'
                          : done
                            ? 'rgba(56, 211, 159, 0.22)'
                            : 'rgba(255, 255, 255, 0.08)',
                        color: current ? '#14110a' : done ? 'var(--ok)' : 'var(--muted)',
                        border: current
                          ? '2px solid #fff8e7'
                          : done
                            ? '1px solid var(--ok)'
                            : '1px solid rgba(255,255,255,0.14)',
                        boxShadow: current ? '0 0 16px rgba(230, 190, 90, 0.55)' : 'none',
                      }}
                    >
                      {done ? '✓' : num}
                    </span>
                  );
                })}
              </div>

              <div style={{ fontSize: 'clamp(18px, 2.4vw, 24px)', fontWeight: 700, color: 'var(--ink)' }}>
                {currentRelayRole === 'final' ? '🎯 ' : '🎭 '}
                {roleLabel}
              </div>

              {/* Reloj grande del relevo actual */}
              <div
                style={{
                  fontSize: 'clamp(56px, 9vw, 96px)',
                  fontWeight: 900,
                  fontVariantNumeric: 'tabular-nums',
                  lineHeight: 1,
                  color: isRelayUrgent || relayPhase === 'expired' ? 'var(--miss)' : 'var(--gold-bright)',
                  textShadow: isRelayUrgent
                    ? '0 0 28px rgba(255, 92, 108, 0.55)'
                    : '0 0 24px rgba(230, 190, 90, 0.25)',
                }}
              >
                {formatSecClock(displayRelayMs)}
              </div>

              {/* Barra de progreso */}
              <div
                style={{
                  width: '100%',
                  maxWidth: 520,
                  height: 10,
                  borderRadius: 999,
                  background: 'rgba(255, 255, 255, 0.1)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    width: `${relayPct}%`,
                    height: '100%',
                    borderRadius: 999,
                    background:
                      isRelayUrgent || relayPhase === 'expired'
                        ? 'linear-gradient(90deg, #ff5c6c, #ff925c)'
                        : 'linear-gradient(90deg, #e6be5a, #f7df91)',
                    transition: 'width 80ms linear',
                  }}
                />
              </div>

              {relayPhase === 'expired' && (
                <div style={{ color: '#ff9aa4', fontWeight: 700, fontSize: 17 }}>
                  {currentRelayStep < currentTotalMembers
                    ? `¡Tiempo de Persona ${currentRelayStep} terminado! Pasa a Persona ${currentRelayStep + 1}.`
                    : '¡Se acabó el tiempo para adivinar! Revela la respuesta cuando estén listos.'}
                </div>
              )}

              {/* Controles del operador */}
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: 'center', marginTop: 6 }}>
                {relayPhase === 'paused_ready' && (
                  <button
                    type="button"
                    className="btn btn-gold btn-lg"
                    onClick={handleStartCurrentStepTimer}
                  >
                    ▶ Iniciar tiempo ({currentStepDurationSec} s)
                  </button>
                )}

                {currentRelayStep < currentTotalMembers ? (
                  <>
                    <button
                      type="button"
                      className="btn btn-gold btn-lg"
                      onClick={handleNextRelayPerson}
                    >
                      Siguiente persona ({currentRelayStep + 1} / {currentTotalMembers}) →
                    </button>
                    <button type="button" className="btn" onClick={handleShowAnswer}>
                      Saltar a respuesta
                    </button>
                  </>
                ) : (
                  <button type="button" className="btn btn-gold btn-lg" onClick={handleShowAnswer}>
                    Mostrar respuesta
                  </button>
                )}
              </div>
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

        {/* Marcador de equipos con scroll y botón Editar (puntos + integrantes) */}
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
                  {editingScores && <th style={{ width: 130 }}>Personas</th>}
                  <th style={{ width: editingScores ? 140 : 90 }}>Puntos</th>
                </tr>
              </thead>
              <tbody>
                {(editingScores ? editedTeams : round.teams).map((team, idx) => {
                  const isTurn = !editingScores && round.status !== 'ROUND_COMPLETE' && idx === round.currentTeamIdx;
                  const members = getTeamMemberCount(team, defaultTeamSize);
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
                        {!editingScores && (
                          <span style={{ display: 'block', fontSize: 12, color: 'var(--muted)', fontWeight: 400 }}>
                            {members} personas
                          </span>
                        )}
                      </td>
                      {editingScores && (
                        <td>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '4px 8px' }}
                              disabled={members <= 2}
                              onClick={() =>
                                setEditedTeams((prev) =>
                                  prev.map((t) =>
                                    t.id === team.id ? { ...t, memberCount: clampMemberCount(members - 1, defaultTeamSize) } : t,
                                  ),
                                )
                              }
                            >
                              −
                            </button>
                            <strong style={{ minWidth: 24, textAlign: 'center' }}>{members}</strong>
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '4px 8px' }}
                              disabled={members >= 20}
                              onClick={() =>
                                setEditedTeams((prev) =>
                                  prev.map((t) =>
                                    t.id === team.id ? { ...t, memberCount: clampMemberCount(members + 1, defaultTeamSize) } : t,
                                  ),
                                )
                              }
                            >
                              +
                            </button>
                          </div>
                        </td>
                      )}
                      <td>
                        {editingScores ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '4px 8px' }}
                              disabled={team.score <= 0}
                              onClick={() =>
                                setEditedTeams((prev) =>
                                  prev.map((t) => (t.id === team.id ? { ...t, score: Math.max(0, t.score - 1) } : t)),
                                )
                              }
                            >
                              −
                            </button>
                            <strong style={{ minWidth: 24, textAlign: 'center', color: 'var(--gold-bright)' }}>
                              {team.score}
                            </strong>
                            <button
                              type="button"
                              className="btn"
                              style={{ padding: '4px 8px' }}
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
        message="Se reiniciará la ronda actual de Adivina la película y podrás volver a elegir equipos, integrantes e intentos."
        confirmLabel="Sí, nueva ronda"
        onConfirm={() => void handleResetRound()}
        onCancel={() => setConfirmNewRound(false)}
      />
    </div>
  );
}
