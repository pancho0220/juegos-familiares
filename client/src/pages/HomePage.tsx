import { ENABLED_PHASES } from '../config/phases';
import type { RoutePath } from '../components/StageShell';

interface HomePageProps {
  onNavigate: (path: RoutePath) => void;
}

export function HomePage({ onNavigate }: HomePageProps) {
  return (
    <div>
      <section className="home-hero">
        <h1>Juegos de Fin de Año 2027</h1>
        <p>Elige un juego para comenzar la noche familiar.</p>
      </section>

      <section className="tiles-grid" aria-label="Menú de juegos">
        <button
          type="button"
          className="game-tile"
          disabled={!ENABLED_PHASES.wordGuess}
          onClick={() => onNavigate('/word-guess')}
        >
          <span className="tile-badge">Disponible</span>
          <h2>Adivina la palabra</h2>
          <p>
            Pistas verbales contrarreloj con aviso «dale vuelta», mezcla de diccionario general y
            familiar, modos Niño y Adulto y tabla de puntajes.
          </p>
        </button>

        <button
          type="button"
          className="game-tile"
          disabled={!ENABLED_PHASES.movieGuess}
          onClick={() => onNavigate('/movie-guess')}
        >
          <span className={`tile-badge ${ENABLED_PHASES.movieGuess ? '' : 'soon'}`}>
            {ENABLED_PHASES.movieGuess ? 'Disponible' : 'En construcción'}
          </span>
          <h2>Adivina la película</h2>
          <p>
            Mímica por equipos estilo teléfono descompuesto para 2 a 10 equipos, dificultad por
            turno y revelación con destello VIP.
          </p>
        </button>

        <button
          type="button"
          className="game-tile"
          disabled={!ENABLED_PHASES.bingo}
          onClick={() => onNavigate('/bingo')}
        >
          <span className={`tile-badge ${ENABLED_PHASES.bingo ? '' : 'soon'}`}>
            {ENABLED_PHASES.bingo ? 'Disponible' : 'En construcción'}
          </span>
          <h2>Bingo</h2>
          <p>
            Sorteo numérico del 1 al 100 con voz local en español de México, velocidad ajustable y
            tablero ordenado para verificar cartones.
          </p>
        </button>
      </section>

      <div className="panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 14 }}>
        <div>
          <strong style={{ color: 'var(--gold-bright)', fontSize: 17 }}>Preparación antes de jugar</strong>
          <p style={{ margin: '4px 0 0', color: 'var(--muted)', fontSize: 14 }}>
            Agrega frases de la familia en Diccionarios o ajusta tiempos y prueba el sonido en Configuración.
          </p>
        </div>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button type="button" className="btn" onClick={() => onNavigate('/dictionaries')}>
            Abrir Diccionarios
          </button>
          <button type="button" className="btn btn-gold" onClick={() => onNavigate('/settings')}>
            Abrir Configuración
          </button>
        </div>
      </div>
    </div>
  );
}
