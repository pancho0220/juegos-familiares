import { useState, type ReactNode } from 'react';
import { FireworksCanvas } from './FireworksCanvas';
import { audioEngine } from '../engines/audioEngine';

export type RoutePath = '/' | '/word-guess' | '/movie-guess' | '/bingo' | '/settings' | '/dictionaries';

interface StageShellProps {
  currentPath: RoutePath;
  onNavigate: (path: RoutePath) => void;
  /** Oculta accesos de administración durante juego activo para evitar filtraciones */
  inActiveGameplay?: boolean;
  ambientFireworks?: boolean;
  burstNonce: number;
  children: ReactNode;
}

export function StageShell({
  currentPath,
  onNavigate,
  inActiveGameplay = false,
  ambientFireworks = true,
  burstNonce,
  children,
}: StageShellProps) {
  const [isFullscreen, setIsFullscreen] = useState(
    typeof document !== 'undefined' && Boolean(document.fullscreenElement),
  );

  const toggleFullscreen = async () => {
    audioEngine.unlock();
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      } else {
        await document.exitFullscreen();
        setIsFullscreen(false);
      }
    } catch {
      // ignore if browser disallows fullscreen
    }
  };

  const handleStageClick = (e: React.MouseEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (!target) return;
    const interactive = target.closest('button, input[type="checkbox"]') as HTMLElement | null;
    if (!interactive) return;
    if ((interactive as HTMLButtonElement).disabled) return;
    if (interactive.dataset.noClickSound === 'true') return;
    audioEngine.playClick();
  };

  return (
    <div className="stage-root" onPointerDown={() => audioEngine.unlock()} onClick={handleStageClick}>
      <div className="stage-watermark" aria-hidden="true">
        2027
      </div>
      <FireworksCanvas ambientActive={ambientFireworks && !inActiveGameplay} burstNonce={burstNonce} />

      <header className="stage-topbar">
        <button type="button" className="stage-brand" onClick={() => onNavigate('/')}>
          <span>✨</span>
          <span>Fin de Año 2027</span>
        </button>

        <nav className="stage-nav" aria-label="Navegación principal">
          {currentPath !== '/' && (
            <button type="button" className="btn" onClick={() => onNavigate('/')}>
              Inicio
            </button>
          )}
          {!inActiveGameplay && (
            <>
              <button
                type="button"
                className={`btn ${currentPath === '/dictionaries' ? 'btn-gold' : ''}`}
                onClick={() => onNavigate('/dictionaries')}
              >
                Diccionarios
              </button>
              <button
                type="button"
                className={`btn ${currentPath === '/settings' ? 'btn-gold' : ''}`}
                onClick={() => onNavigate('/settings')}
              >
                Configuración
              </button>
            </>
          )}
          <button type="button" className="btn" onClick={toggleFullscreen}>
            {isFullscreen ? 'Salir pantalla completa' : 'Pantalla completa'}
          </button>
        </nav>
      </header>

      <main className="stage-content">{children}</main>
    </div>
  );
}
