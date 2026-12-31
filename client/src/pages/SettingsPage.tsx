import { useEffect, useState } from 'react';
import type { HealthStatus, SettingsFile } from '@shared/types';
import { api, ApiError } from '../api/client';
import { audioEngine } from '../engines/audioEngine';
import { ConfirmModal } from '../components/ConfirmModal';
import { SegmentedDifficulty } from '../components/SegmentedDifficulty';

interface SettingsPageProps {
  settings: SettingsFile;
  onSettingsUpdated: (next: SettingsFile) => void;
}

export function SettingsPage({ settings, onSettingsUpdated }: SettingsPageProps) {
  const [draft, setDraft] = useState<SettingsFile>(settings);
  const [health, setHealth] = useState<HealthStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [confirmAction, setConfirmAction] = useState<'scores-wg' | 'scores-mg' | 'history' | null>(null);

  useEffect(() => {
    setDraft(settings);
  }, [settings]);

  const loadHealth = async () => {
    try {
      const h = await api.getHealth();
      setHealth(h);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'No se pudo consultar el estado del sistema.';
      setStatusMsg({ kind: 'error', text: msg });
    }
  };

  useEffect(() => {
    void loadHealth();
  }, []);

  const handleSave = async () => {
    setSaving(true);
    setStatusMsg(null);
    try {
      const updated = await api.updateSettings({
        wordGuess: draft.wordGuess,
        movieGuess: draft.movieGuess,
        bingo: draft.bingo,
      });
      onSettingsUpdated(updated);
      setStatusMsg({ kind: 'success', text: 'Configuración guardada en disco y recargada en memoria.' });
      void loadHealth();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'No se pudo guardar la configuración.';
      setStatusMsg({ kind: 'error', text: msg });
    } finally {
      setSaving(false);
    }
  };

  const handleConfirmDestructive = async () => {
    const action = confirmAction;
    setConfirmAction(null);
    if (!action) return;
    try {
      if (action === 'scores-wg') {
        await api.clearScores('word-guess');
        setStatusMsg({ kind: 'success', text: 'Marcadores de Adivina la palabra limpiados.' });
      } else if (action === 'scores-mg') {
        await api.clearScores('movie-guess');
        setStatusMsg({ kind: 'success', text: 'Marcadores de Adivina la película limpiados.' });
      } else {
        await api.clearWordGuessHistory();
        setStatusMsg({ kind: 'success', text: 'Historial de 24 horas borrado.' });
      }
      void loadHealth();
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Error al ejecutar la limpieza.';
      setStatusMsg({ kind: 'error', text: msg });
    }
  };

  const wg = draft.wordGuess;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, color: 'var(--gold-bright)', fontSize: 30 }}>Configuración</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--muted)' }}>
            Ajusta valores por defecto, prueba el audio del proyector y revisa el estado del sistema.
          </p>
        </div>
        <button
          type="button"
          data-no-click-sound="true"
          className="btn btn-gold"
          onClick={() => {
            audioEngine.playTestSound();
            setStatusMsg({ kind: 'info', text: 'Sonido de prueba reproducido. Verifica el volumen en el proyector/TV.' });
          }}
        >
          🔊 Probar sonido
        </button>
      </div>

      {statusMsg && (
        <div className={`alert-banner ${statusMsg.kind}`}>
          <span>{statusMsg.text}</span>
          <button type="button" className="btn" onClick={() => setStatusMsg(null)}>
            Cerrar
          </button>
        </div>
      )}

      {/* Estado del sistema */}
      <section className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18, color: 'var(--gold)' }}>Estado del sistema</h2>
          <button type="button" className="btn" onClick={() => void loadHealth()}>
            Actualizar
          </button>
        </div>
        {health ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <div style={{ background: '#0c0e17', padding: 14, borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>Servidor local</div>
              <strong style={{ color: 'var(--ok)', fontSize: 16 }}>Activo (127.0.0.1)</strong>
            </div>
            <div style={{ background: '#0c0e17', padding: 14, borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>Diccionario General (Niño / Adulto)</div>
              <strong style={{ fontSize: 16 }}>
                {health.countsByPool.general.nino} / {health.countsByPool.general.adulto} ({health.countsByPool.general.nino + health.countsByPool.general.adulto})
              </strong>
            </div>
            <div style={{ background: '#0c0e17', padding: 14, borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>Diccionario Familiar (Niño / Adulto)</div>
              <strong style={{ fontSize: 16 }}>
                {health.countsByPool.family.nino} / {health.countsByPool.family.adulto}
              </strong>
            </div>
            <div style={{ background: '#0c0e17', padding: 14, borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>Películas (Niño / Adulto)</div>
              <strong style={{ fontSize: 16 }}>
                {health.countsByPool.movies.nino} / {health.countsByPool.movies.adulto} ({health.countsByPool.movies.nino + health.countsByPool.movies.adulto})
              </strong>
            </div>
            {health.bingoAudio && (
              <div style={{ background: '#0c0e17', padding: 14, borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)' }}>
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Audios Bingo (DaliaNeural)</div>
                <strong
                  style={{
                    fontSize: 16,
                    color: health.bingoAudio.present === health.bingoAudio.expected ? 'var(--ok)' : 'var(--warn)',
                  }}
                >
                  {health.bingoAudio.present} / {health.bingoAudio.expected} MP3
                </strong>
              </div>
            )}
            <div style={{ background: '#0c0e17', padding: 14, borderRadius: 12, border: '1px solid rgba(255,255,255,0.08)' }}>
              <div style={{ fontSize: 12, color: 'var(--muted)' }}>Última escritura en disco</div>
              <strong style={{ fontSize: 14 }}>
                {health.lastWriteAt ? new Date(health.lastWriteAt).toLocaleTimeString('es-MX') : 'Sin cambios aún'}
              </strong>
            </div>
          </div>
        ) : (
          <p style={{ margin: 0, color: 'var(--muted)' }}>Consultando estado...</p>
        )}
        {health && health.recoveryWarnings.length > 0 && (
          <div className="alert-banner error" style={{ marginTop: 12, marginBottom: 0 }}>
            <span>Advertencias de recuperación: {health.recoveryWarnings.join(' | ')}</span>
          </div>
        )}
      </section>

      {/* Configuración Fase 1: Adivina la palabra */}
      <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <h2 style={{ margin: 0, fontSize: 20, color: 'var(--gold)' }}>Adivina la palabra</h2>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 22 }}>
          <div className="slider-2a">
            <div className="slider-2a-head">
              <span>Tiempo base por turno</span>
              <span className="slider-2a-badge">{wg.baseDurationSec} s</span>
            </div>
            <input
              type="range"
              className="range-gold"
              min={15}
              max={180}
              step={5}
              value={wg.baseDurationSec}
              onChange={(e) =>
                setDraft({ ...draft, wordGuess: { ...wg, baseDurationSec: Number(e.target.value) } })
              }
            />
          </div>

          <div className="slider-2a">
            <div className="slider-2a-head">
              <span>Tiempo extra en modo Niño (6+ años)</span>
              <span className="slider-2a-badge">+{wg.easyBonusSec} s</span>
            </div>
            <input
              type="range"
              className="range-gold"
              min={0}
              max={60}
              step={5}
              value={wg.easyBonusSec}
              onChange={(e) =>
                setDraft({ ...draft, wordGuess: { ...wg, easyBonusSec: Number(e.target.value) } })
              }
            />
          </div>

          <div className="slider-2a">
            <div className="slider-2a-head">
              <span>Tiempo para dar la vuelta («¡Dale vuelta!»)</span>
              <span className="slider-2a-badge">{wg.countdownSec} s</span>
            </div>
            <input
              type="range"
              className="range-gold"
              min={1}
              max={30}
              step={1}
              value={wg.countdownSec}
              onChange={(e) =>
                setDraft({ ...draft, wordGuess: { ...wg, countdownSec: Number(e.target.value) } })
              }
            />
          </div>

          <div className="slider-2a">
            <div className="slider-2a-head">
              <span>Enfriamiento de teclas y botones (X / B)</span>
              <span className="slider-2a-badge">{wg.debounceMs} ms</span>
            </div>
            <input
              type="range"
              className="range-gold"
              min={100}
              max={1500}
              step={50}
              value={wg.debounceMs}
              onChange={(e) =>
                setDraft({ ...draft, wordGuess: { ...wg, debounceMs: Number(e.target.value) } })
              }
            />
          </div>

          <div className="slider-2a">
            <div className="slider-2a-head">
              <span>Mezcla de diccionarios</span>
              <span className="slider-2a-badge">
                {wg.familyRatioPct}% Familiar / {100 - wg.familyRatioPct}% General
              </span>
            </div>
            <input
              type="range"
              className="range-gold"
              min={0}
              max={100}
              step={5}
              value={wg.familyRatioPct}
              onChange={(e) =>
                setDraft({ ...draft, wordGuess: { ...wg, familyRatioPct: Number(e.target.value) } })
              }
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 22, alignItems: 'center' }}>
          <div>
            <div style={{ fontSize: 15, marginBottom: 8 }}>Modo por defecto</div>
            <SegmentedDifficulty
              value={wg.defaultDifficulty}
              easyBonusSec={wg.easyBonusSec}
              onChange={(val) => setDraft({ ...draft, wordGuess: { ...wg, defaultDifficulty: val } })}
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', fontSize: 16 }}>
            <input
              type="checkbox"
              checked={wg.noRepeat24h}
              onChange={(e) =>
                setDraft({ ...draft, wordGuess: { ...wg, noRepeat24h: e.target.checked } })
              }
              style={{ width: 20, height: 20, accentColor: 'var(--gold)' }}
            />
            <span>No repetir palabras calificadas en las siguientes 24 horas</span>
          </label>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-danger" onClick={() => setConfirmAction('scores-wg')}>
              Limpiar marcadores (Palabras)
            </button>
            <button type="button" className="btn btn-danger" onClick={() => setConfirmAction('history')}>
              Borrar historial 24 h
            </button>
          </div>
          <button type="button" className="btn btn-gold btn-lg" disabled={saving} onClick={() => void handleSave()}>
            {saving ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </section>

      {/* Configuración Fase 2: Adivina la película */}
      <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <h2 style={{ margin: 0, fontSize: 20, color: 'var(--gold)' }}>Adivina la película</h2>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 22 }}>
          <div className="slider-2a">
            <div className="slider-2a-head">
              <span>Tiempo 1.ª persona (piensa y actúa)</span>
              <span className="slider-2a-badge">{draft.movieGuess.firstActorSec} s</span>
            </div>
            <input
              type="range"
              className="range-gold"
              min={5}
              max={90}
              step={5}
              value={draft.movieGuess.firstActorSec}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  movieGuess: { ...draft.movieGuess, firstActorSec: Number(e.target.value) },
                })
              }
            />
          </div>

          <div className="slider-2a">
            <div className="slider-2a-head">
              <span>Tiempo personas intermedias (relevo)</span>
              <span className="slider-2a-badge">{draft.movieGuess.relayActorSec} s</span>
            </div>
            <input
              type="range"
              className="range-gold"
              min={5}
              max={60}
              step={5}
              value={draft.movieGuess.relayActorSec}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  movieGuess: { ...draft.movieGuess, relayActorSec: Number(e.target.value) },
                })
              }
            />
          </div>

          <div className="slider-2a">
            <div className="slider-2a-head">
              <span>Tiempo última persona (adivina)</span>
              <span className="slider-2a-badge">{draft.movieGuess.finalGuessSec} s</span>
            </div>
            <input
              type="range"
              className="range-gold"
              min={5}
              max={90}
              step={5}
              value={draft.movieGuess.finalGuessSec}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  movieGuess: { ...draft.movieGuess, finalGuessSec: Number(e.target.value) },
                })
              }
            />
          </div>

          <div className="slider-2a">
            <div className="slider-2a-head">
              <span>Integrantes por equipo por defecto</span>
              <span className="slider-2a-badge">{draft.movieGuess.defaultTeamSize} personas</span>
            </div>
            <input
              type="range"
              className="range-gold"
              min={2}
              max={15}
              step={1}
              value={draft.movieGuess.defaultTeamSize}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  movieGuess: { ...draft.movieGuess, defaultTeamSize: Number(e.target.value) },
                })
              }
            />
          </div>

          <div className="slider-2a">
            <div className="slider-2a-head">
              <span>Ventana para cambiar película desconocida</span>
              <span className="slider-2a-badge">{draft.movieGuess.swapWindowSec} s</span>
            </div>
            <input
              type="range"
              className="range-gold"
              min={15}
              max={180}
              step={5}
              value={draft.movieGuess.swapWindowSec}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  movieGuess: { ...draft.movieGuess, swapWindowSec: Number(e.target.value) },
                })
              }
            />
          </div>

          <div className="slider-2a">
            <div className="slider-2a-head">
              <span>Intentos por equipo por defecto</span>
              <span className="slider-2a-badge">{draft.movieGuess.defaultAttempts}</span>
            </div>
            <input
              type="range"
              className="range-gold"
              min={1}
              max={10}
              step={1}
              value={draft.movieGuess.defaultAttempts}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  movieGuess: { ...draft.movieGuess, defaultAttempts: Number(e.target.value) },
                })
              }
            />
          </div>

          <div>
            <div style={{ fontSize: 15, marginBottom: 8 }}>Modo por defecto al iniciar turno</div>
            <SegmentedDifficulty
              value={draft.movieGuess.defaultDifficulty}
              onChange={(val) =>
                setDraft({ ...draft, movieGuess: { ...draft.movieGuess, defaultDifficulty: val } })
              }
            />
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 12, cursor: 'pointer', fontSize: 16 }}>
            <input
              type="checkbox"
              checked={draft.movieGuess.melodyEnabled}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  movieGuess: { ...draft.movieGuess, melodyEnabled: e.target.checked },
                })
              }
              style={{ width: 20, height: 20, accentColor: 'var(--gold)' }}
            />
            <span>Reproducir melodía M1 (acelerada en últimos 5 s) durante la actuación</span>
          </label>
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <button type="button" className="btn btn-danger" onClick={() => setConfirmAction('scores-mg')}>
            Limpiar marcadores (Películas)
          </button>
          <button type="button" className="btn btn-gold btn-lg" disabled={saving} onClick={() => void handleSave()}>
            {saving ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </section>

      {/* Configuración Fase 3: Bingo */}
      <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
        <h2 style={{ margin: 0, fontSize: 20, color: 'var(--gold)' }}>Bingo</h2>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 22 }}>
          <div className="slider-2a">
            <div className="slider-2a-head">
              <span>Número máximo por defecto</span>
              <span className="slider-2a-badge">1 – {draft.bingo.defaultMaxNumber}</span>
            </div>
            <input
              type="range"
              className="range-gold"
              min={10}
              max={100}
              step={5}
              value={draft.bingo.defaultMaxNumber}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  bingo: { ...draft.bingo, defaultMaxNumber: Number(e.target.value) },
                })
              }
            />
          </div>

          <div className="slider-2a">
            <div className="slider-2a-head">
              <span>Pausa por defecto entre números</span>
              <span className="slider-2a-badge">{draft.bingo.defaultIntervalSec} s</span>
            </div>
            <input
              type="range"
              className="range-gold"
              min={1}
              max={15}
              step={1}
              value={draft.bingo.defaultIntervalSec}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  bingo: { ...draft.bingo, defaultIntervalSec: Number(e.target.value) },
                })
              }
            />
          </div>
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', paddingTop: 12, borderTop: '1px solid rgba(255,255,255,0.08)' }}>
          <button type="button" className="btn btn-gold btn-lg" disabled={saving} onClick={() => void handleSave()}>
            {saving ? 'Guardando...' : 'Guardar cambios'}
          </button>
        </div>
      </section>

      <ConfirmModal
        open={confirmAction !== null}
        title={
          confirmAction === 'scores-wg'
            ? '¿Limpiar marcadores de Palabras?'
            : confirmAction === 'scores-mg'
              ? '¿Limpiar marcadores de Películas?'
              : '¿Borrar historial de 24 horas?'
        }
        message={
          confirmAction === 'scores-wg'
            ? 'Se eliminarán todos los puntajes guardados de Adivina la palabra.'
            : confirmAction === 'scores-mg'
              ? 'Se reiniciarán a 0 los puntajes de equipos de Adivina la película.'
              : 'Se reiniciará el registro de palabras usadas en las últimas 24 horas.'
        }
        confirmLabel="Sí, limpiar"
        onConfirm={() => void handleConfirmDestructive()}
        onCancel={() => setConfirmAction(null)}
      />
    </div>
  );
}
