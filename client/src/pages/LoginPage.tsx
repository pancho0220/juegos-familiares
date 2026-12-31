import { useState, type FormEvent } from 'react';
import { api, ApiError } from '../api/client';
import { FireworksCanvas } from '../components/FireworksCanvas';

interface LoginPageProps {
  onAuthenticated: () => void;
}

export function LoginPage({ onAuthenticated }: LoginPageProps) {
  const [user, setUser] = useState('familia');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    try {
      await api.login(user.trim(), password);
      onAuthenticated();
    } catch (err) {
      setErrorMsg(
        err instanceof ApiError ? err.message : 'No se pudo iniciar sesión. Intenta de nuevo.',
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="stage-root" style={{ alignItems: 'center', justifyContent: 'center' }}>
      <div className="watermark-2027" aria-hidden="true">
        2027
      </div>
      <FireworksCanvas ambientActive burstNonce={0} />

      <div
        className="panel"
        style={{
          position: 'relative',
          zIndex: 2,
          width: 'min(440px, 92vw)',
          display: 'flex',
          flexDirection: 'column',
          gap: 18,
          padding: '32px 28px',
        }}
      >
        <div style={{ textAlign: 'center' }}>
          <span className="tile-badge" style={{ marginBottom: 10 }}>
            Acceso familiar
          </span>
          <h1 style={{ margin: '8px 0 4px', color: 'var(--gold-bright)', fontSize: 28 }}>
            Juegos de Fin de Año 2027
          </h1>
          <p style={{ margin: 0, color: 'var(--muted)', fontSize: 15 }}>
            Inicia sesión una vez; tu acceso quedará guardado automáticamente.
          </p>
        </div>

        {errorMsg && (
          <div className="alert-banner error" style={{ marginBottom: 0 }}>
            <span>{errorMsg}</span>
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ color: 'var(--gold)', fontWeight: 700, fontSize: 14 }}>Usuario</span>
            <input
              className="text-input"
              autoComplete="username"
              value={user}
              onChange={(e) => setUser(e.target.value)}
              required
            />
          </label>

          <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <span style={{ color: 'var(--gold)', fontWeight: 700, fontSize: 14 }}>Contraseña</span>
            <input
              className="text-input"
              type="password"
              autoComplete="current-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </label>

          <button
            type="submit"
            className="btn btn-gold btn-lg"
            disabled={submitting || !user.trim() || !password}
            style={{ marginTop: 6 }}
          >
            {submitting ? 'Verificando...' : 'Entrar a los juegos'}
          </button>
        </form>
      </div>
    </div>
  );
}
