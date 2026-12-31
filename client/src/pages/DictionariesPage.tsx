import { useEffect, useState } from 'react';
import type { DictionariesResponse, DictionaryItem, DictionaryPool, Difficulty } from '@shared/types';
import { api, ApiError } from '../api/client';
import { ConfirmModal } from '../components/ConfirmModal';
import { SegmentedDifficulty } from '../components/SegmentedDifficulty';

export function DictionariesPage() {
  const [pool, setPool] = useState<DictionaryPool>('family');
  const [data, setData] = useState<DictionariesResponse | null>(null);
  const [bulkText, setBulkText] = useState('');
  const [addDifficulty, setAddDifficulty] = useState<Difficulty>('adulto');
  const [filterDiff, setFilterDiff] = useState<Difficulty | 'all'>('all');
  const [listVisible, setListVisible] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState('');
  const [editDiff, setEditDiff] = useState<Difficulty>('adulto');
  const [pendingDelete, setPendingDelete] = useState<DictionaryItem | null>(null);
  const [feedback, setFeedback] = useState<{ kind: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const loadDictionaries = async () => {
    try {
      const res = await api.getDictionaries();
      setData(res);
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof ApiError ? err.message : 'No se pudieron cargar los diccionarios.',
      });
    }
  };

  useEffect(() => {
    void loadDictionaries();
  }, []);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = bulkText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line.length > 0);
    if (lines.length === 0) {
      setFeedback({ kind: 'error', text: 'Escribe al menos una palabra o frase.' });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const res = await api.addDictionaryItems(
        pool,
        lines.map((text) => ({ text, difficulty: addDifficulty })),
      );
      setBulkText('');
      setFeedback({
        kind: 'success',
        text: `Agregadas: ${res.added.length}. Duplicadas omitidas: ${res.skippedDuplicates}. Vacías omitidas: ${res.skippedEmpty}.`,
      });
      await loadDictionaries();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof ApiError ? err.message : 'Error al agregar elementos.',
      });
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (item: DictionaryItem) => {
    setEditingId(item.id);
    setEditText(item.text);
    setEditDiff(item.difficulty);
  };

  const saveEdit = async () => {
    if (!editingId) return;
    setBusy(true);
    setFeedback(null);
    try {
      await api.updateDictionaryItem(pool, editingId, { text: editText, difficulty: editDiff });
      setEditingId(null);
      setFeedback({ kind: 'success', text: 'Elemento actualizado en disco.' });
      await loadDictionaries();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof ApiError ? err.message : 'No se pudo actualizar el elemento.',
      });
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    setBusy(true);
    try {
      await api.deleteDictionaryItem(pool, target.id);
      setFeedback({ kind: 'success', text: `Se eliminó «${target.text}».` });
      await loadDictionaries();
    } catch (err) {
      setFeedback({
        kind: 'error',
        text: err instanceof ApiError ? err.message : 'No se pudo eliminar el elemento.',
      });
    } finally {
      setBusy(false);
    }
  };

  const poolItems = data ? data.dictionaries[pool] : [];
  const counts = data ? data.countsByPool[pool] : { nino: 0, adulto: 0 };
  const visibleItems = filterDiff === 'all' ? poolItems : poolItems.filter((i) => i.difficulty === filterDiff);
  const isLastInDifficulty = pendingDelete ? counts[pendingDelete.difficulty] <= 1 : false;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
        <div>
          <h1 style={{ margin: 0, color: 'var(--gold-bright)', fontSize: 30 }}>Diccionarios</h1>
          <p style={{ margin: '4px 0 0', color: 'var(--muted)' }}>
            Agrega palabras y frases familiares guardadas en disco. La lista existente inicia oculta para evitar filtraciones en el proyector.
          </p>
        </div>

        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button
            type="button"
            className={`btn ${pool === 'family' ? 'btn-gold' : ''}`}
            onClick={() => {
              setPool('family');
              setListVisible(false);
              setEditingId(null);
            }}
          >
            Familiar ({data ? data.dictionaries.family.length : 0})
          </button>
          <button
            type="button"
            className={`btn ${pool === 'general' ? 'btn-gold' : ''}`}
            onClick={() => {
              setPool('general');
              setListVisible(false);
              setEditingId(null);
            }}
          >
            General ({data ? data.dictionaries.general.length : 0})
          </button>
          <button
            type="button"
            className={`btn ${pool === 'movies' ? 'btn-gold' : ''}`}
            onClick={() => {
              setPool('movies');
              setListVisible(false);
              setEditingId(null);
            }}
          >
            Películas ({data ? data.dictionaries.movies.length : 0})
          </button>
        </div>
      </div>

      {feedback && (
        <div className={`alert-banner ${feedback.kind}`}>
          <span>{feedback.text}</span>
          <button type="button" className="btn" onClick={() => setFeedback(null)}>
            Cerrar
          </button>
        </div>
      )}

      {/* Conteos por modo */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, 1fr)', gap: 12 }}>
        {(['nino', 'adulto'] as const).map((diff) => {
          const lowPool = (pool === 'general' || pool === 'movies') && counts[diff] < 10;
          return (
            <div
              key={diff}
              className="panel"
              style={{
                padding: 16,
                borderColor: lowPool ? 'var(--warn)' : 'var(--gold-dim)',
              }}
            >
              <div style={{ fontSize: 13, color: 'var(--muted)' }}>
                Modo {diff === 'nino' ? 'Niño' : 'Adulto'}
              </div>
              <div style={{ fontSize: 28, fontWeight: 900, color: 'var(--gold-bright)' }}>{counts[diff]}</div>
              {lowPool && (
                <div style={{ fontSize: 12, color: 'var(--warn)' }}>Pocas entradas (&lt;10)</div>
              )}
              {pool === 'family' && counts[diff] < 5 && (
                <div style={{ fontSize: 12, color: 'var(--muted)' }}>Sugerencia: agrega más frases familiares</div>
              )}
            </div>
          );
        })}
      </div>

      {/* Caja de alta rápida */}
      <form className="panel" onSubmit={handleAdd} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <h2 style={{ margin: 0, fontSize: 18, color: 'var(--gold)' }}>
          Alta rápida en diccionario {pool === 'family' ? 'Familiar' : pool === 'general' ? 'General' : 'Películas'}
        </h2>
        <div style={{ maxWidth: 360 }}>
          <SegmentedDifficulty value={addDifficulty} onChange={setAddDifficulty} />
        </div>
        <textarea
          className="text-area"
          rows={3}
          placeholder="Escribe una palabra o pega varias frases (una por línea)..."
          value={bulkText}
          onChange={(e) => setBulkText(e.target.value)}
        />
        <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-gold" disabled={busy}>
            {busy ? 'Guardando...' : 'Agregar al diccionario'}
          </button>
        </div>
      </form>

      {/* Lista oculta por defecto */}
      <section className="panel" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10 }}>
          <h2 style={{ margin: 0, fontSize: 18, color: 'var(--gold)' }}>
            Lista actual ({poolItems.length})
          </h2>
          <button
            type="button"
            className={`btn ${listVisible ? '' : 'btn-danger'}`}
            onClick={() => setListVisible((v) => !v)}
          >
            {listVisible ? 'Ocultar lista' : 'Mostrar lista — que nadie mire la pantalla'}
          </button>
        </div>

        {!listVisible ? (
          <p style={{ margin: 0, color: 'var(--muted)', padding: '12px 0' }}>
            Lista oculta para proteger las respuestas en el proyector. Puedes seguir agregando frases arriba sin mostrar la lista.
          </p>
        ) : (
          <>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {(['all', 'nino', 'adulto'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  className={`btn ${filterDiff === f ? 'btn-gold' : ''}`}
                  onClick={() => setFilterDiff(f)}
                >
                  {f === 'all' ? 'Todas' : f === 'nino' ? 'Niño' : 'Adulto'}
                </button>
              ))}
            </div>

            <div className="scroll-list">
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Palabra / Frase</th>
                    <th>Modo</th>
                    <th style={{ width: 190 }}>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  {visibleItems.map((item) => (
                    <tr key={item.id}>
                      <td>
                        {editingId === item.id ? (
                          <input
                            className="text-input"
                            style={{ fontSize: 15, padding: '6px 10px' }}
                            value={editText}
                            onChange={(e) => setEditText(e.target.value)}
                          />
                        ) : (
                          item.text
                        )}
                      </td>
                      <td>
                        {editingId === item.id ? (
                          <select
                            className="text-input"
                            style={{ fontSize: 14, padding: '6px 10px' }}
                            value={editDiff}
                            onChange={(e) => setEditDiff(e.target.value as Difficulty)}
                          >
                            <option value="nino">Niño</option>
                            <option value="adulto">Adulto</option>
                          </select>
                        ) : (
                          <span className={`diff-pill ${item.difficulty}`}>
                            {item.difficulty === 'nino' ? 'Niño' : 'Adulto'}
                          </span>
                        )}
                      </td>
                      <td>
                        {editingId === item.id ? (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" className="btn btn-gold" onClick={() => void saveEdit()}>
                              Guardar
                            </button>
                            <button type="button" className="btn" onClick={() => setEditingId(null)}>
                              Cancelar
                            </button>
                          </div>
                        ) : (
                          <div style={{ display: 'flex', gap: 6 }}>
                            <button type="button" className="btn" onClick={() => startEdit(item)}>
                              Editar
                            </button>
                            <button
                              type="button"
                              className="btn btn-danger"
                              onClick={() => setPendingDelete(item)}
                            >
                              Borrar
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                  {visibleItems.length === 0 && (
                    <tr>
                      <td colSpan={3} style={{ color: 'var(--muted)', textAlign: 'center', padding: 20 }}>
                        No hay elementos en este filtro.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      <ConfirmModal
        open={pendingDelete !== null}
        title="¿Eliminar elemento?"
        message={
          isLastInDifficulty
            ? `Advertencia: «${pendingDelete?.text}» es el último elemento en este modo. ¿Seguro que deseas eliminarlo?`
            : `¿Deseas eliminar «${pendingDelete?.text}» del diccionario?`
        }
        confirmLabel="Sí, eliminar"
        onConfirm={() => void confirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
