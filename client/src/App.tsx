import { Component, useCallback, useEffect, useState, type ReactNode } from 'react';
import type { SettingsFile } from '@shared/types';
import { api, ApiError } from './api/client';
import { ENABLED_PHASES } from './config/phases';
import { StageShell, type RoutePath } from './components/StageShell';
import { HomePage } from './pages/HomePage';
import { SettingsPage } from './pages/SettingsPage';
import { DictionariesPage } from './pages/DictionariesPage';
import { WordGuessPage } from './pages/WordGuessPage';
import { MovieGuessPage } from './pages/MovieGuessPage';
import { BingoPage } from './pages/BingoPage';
import { LoginPage } from './pages/LoginPage';

const DEFAULT_SETTINGS: SettingsFile = {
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
};

function resolvePath(pathname: string): RoutePath {
  if (pathname === '/word-guess' && ENABLED_PHASES.wordGuess) return '/word-guess';
  if (pathname === '/movie-guess' && ENABLED_PHASES.movieGuess) return '/movie-guess';
  if (pathname === '/bingo' && ENABLED_PHASES.bingo) return '/bingo';
  if (pathname === '/settings') return '/settings';
  if (pathname === '/dictionaries') return '/dictionaries';
  return '/';
}

class ErrorBoundary extends Component<{ children: ReactNode; onReset: () => void }, { hasError: boolean }> {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="stage-root" style={{ alignItems: 'center', justifyContent: 'center' }}>
          <div className="panel" style={{ maxWidth: 480, textAlign: 'center' }}>
            <h2 style={{ color: 'var(--gold-bright)', marginTop: 0 }}>Ocurrió un error en la pantalla</h2>
            <p style={{ color: 'var(--muted)' }}>
              Tus datos guardados en disco permanecen intactos. Puedes volver al menú inicial.
            </p>
            <button
              type="button"
              className="btn btn-gold"
              onClick={() => {
                this.setState({ hasError: false });
                this.props.onReset();
              }}
            >
              Volver al inicio
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function App() {
  const [path, setPath] = useState<RoutePath>(() => resolvePath(window.location.pathname));
  const [settings, setSettings] = useState<SettingsFile>(DEFAULT_SETTINGS);
  const [authState, setAuthState] = useState<'checking' | 'login_required' | 'ready'>('checking');
  const [loadError, setLoadError] = useState<string | null>(null);
  const [inActiveGameplay, setInActiveGameplay] = useState(false);
  const [burstNonce, setBurstNonce] = useState(0);

  const navigate = useCallback((nextPath: RoutePath) => {
    const allowed = resolvePath(nextPath);
    if (window.location.pathname !== allowed) {
      window.history.pushState({}, '', allowed);
    }
    setPath(allowed);
  }, []);

  useEffect(() => {
    const onPopState = () => {
      setPath(resolvePath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const loadSettings = useCallback(async () => {
    try {
      const s = await api.getSettings();
      setSettings(s);
      setLoadError(null);
      setAuthState('ready');
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        setAuthState('login_required');
        return;
      }
      setLoadError(err instanceof ApiError ? err.message : 'No se pudo conectar con el servidor.');
      setAuthState('ready');
    }
  }, []);

  const checkAuthAndBoot = useCallback(async () => {
    try {
      const status = await api.getAuthStatus();
      if (status.authEnabled && !status.authenticated) {
        setAuthState('login_required');
        return;
      }
    } catch {
      // Si falla /api/auth/status (red caída), caer al flujo normal con mensaje de error
    }
    await loadSettings();
  }, [loadSettings]);

  useEffect(() => {
    void checkAuthAndBoot();
  }, [checkAuthAndBoot]);

  const triggerCelebration = useCallback(() => {
    setBurstNonce((n) => n + 1);
  }, []);

  if (authState === 'checking') {
    return (
      <div className="stage-root" style={{ alignItems: 'center', justifyContent: 'center' }}>
        <div className="panel" style={{ padding: '28px 36px', color: 'var(--gold)' }}>
          Cargando Juegos de Fin de Año 2027...
        </div>
      </div>
    );
  }

  if (authState === 'login_required') {
    return <LoginPage onAuthenticated={() => void loadSettings()} />;
  }

  return (
    <ErrorBoundary onReset={() => navigate('/')}>
      <StageShell
        currentPath={path}
        onNavigate={navigate}
        inActiveGameplay={inActiveGameplay}
        ambientFireworks={path === '/'}
        burstNonce={burstNonce}
      >
        {loadError && (
          <div className="alert-banner error">
            <span>{loadError}</span>
            <button type="button" className="btn" onClick={() => void loadSettings()}>
              Reintentar
            </button>
          </div>
        )}

        {path === '/' && <HomePage onNavigate={navigate} />}
        {path === '/word-guess' && (
          <WordGuessPage
            settings={settings}
            onActiveChange={setInActiveGameplay}
            onCelebration={triggerCelebration}
          />
        )}
        {path === '/movie-guess' && (
          <MovieGuessPage
            settings={settings}
            onActiveChange={setInActiveGameplay}
            onCelebration={triggerCelebration}
          />
        )}
        {path === '/bingo' && (
          <BingoPage
            settings={settings}
            onActiveChange={setInActiveGameplay}
            onCelebration={triggerCelebration}
          />
        )}
        {path === '/settings' && (
          <SettingsPage settings={settings} onSettingsUpdated={setSettings} />
        )}
        {path === '/dictionaries' && <DictionariesPage />}
      </StageShell>
    </ErrorBoundary>
  );
}
