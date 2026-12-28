import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Rostro } from './componentes/Bigote';
import { Marca, Navegacion, VISTAS, type Vista } from './componentes/Barra';
import { Chat, useChat } from './componentes/Chat';
import { Dias, Episodios, Metodo } from './componentes/Detalles';
import { Grafico } from './componentes/Grafico';
import { Mapa } from './componentes/Mapa';
import { DiaTipico, Ritmo } from './componentes/Patrones';
import { Periodo } from './componentes/Periodo';
import { Metricas, Titular } from './componentes/Resumen';
import { Vidrio } from './componentes/Vidrio';
import { anomaliasEn, detectarAnomalias, type Episodio } from './dominio/anomalias';
import { FRANJA, perfilPorDia } from './dominio/indicadores';
import { decodificar, esCompleto, filtroCompleto, mismoFiltro, type Filtro, type Serie } from './dominio/serie';

export function App() {
  const [serie, setSerie] = useState<Serie | null>(null);
  const [error, setError] = useState(false);
  const [intento, setIntento] = useState(0);

  useEffect(() => {
    let vivo = true;
    setError(false);
    fetch('/datos/serie.json')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((a) => vivo && setSerie(decodificar(a)))
      .catch(() => vivo && setError(true));
    return () => { vivo = false; };
  }, [intento]);

  if (error) {
    return (
      <main className="espera" role="alert">
        <p>No se pudo cargar el histórico.</p>
        <button className="boton" onClick={() => setIntento((n) => n + 1)}>Reintentar</button>
      </main>
    );
  }
  return serie ? <Tablero serie={serie} /> : <main className="espera" aria-busy="true"><p>Cargando histórico…</p></main>;
}

const enHash = (vista: Vista, f: Filtro, completo: boolean) =>
  `#${vista}${completo ? '' : `?${new URLSearchParams({ desde: f.desde, hasta: f.hasta, de: f.horaDesde, a: f.horaHasta })}`}`;

/** La vista y el filtro viven en la URL: se pueden compartir y funciona el botón Atrás. */
function leerHash(serie: Serie): { vista: Vista; filtro: Filtro } {
  const [v, q] = location.hash.slice(1).split('?');
  const p = new URLSearchParams(q ?? '');
  const f: Filtro = { desde: p.get('desde') ?? '', hasta: p.get('hasta') ?? '', horaDesde: p.get('de') ?? '', horaHasta: p.get('a') ?? '' };
  const horas = [f.horaDesde, f.horaHasta].every((h) => /^([01]\d|2[0-3]):[0-5]\d$/.test(h));
  return {
    vista: VISTAS.find((x) => x.id === v)?.id ?? 'resumen',
    filtro: serie.dias.includes(f.desde) && serie.dias.includes(f.hasta) && horas ? f : filtroCompleto(serie),
  };
}

function Tablero({ serie }: { serie: Serie }) {
  const [{ vista, filtro }, setEstado] = useState(() => leerHash(serie));
  const [abierto, setAbierto] = useState(false);
  const [borrador, setBorrador] = useState('');
  const buscador = useRef<HTMLInputElement>(null);
  const perfil = useMemo(() => perfilPorDia(serie, FRANJA), [serie]);
  const anomalias = useMemo(() => detectarAnomalias(serie), [serie]);
  const episodios = useMemo(() => anomaliasEn(anomalias, filtro).filter((a): a is Episodio => a.tipo === 'bajo'), [anomalias, filtro]);

  useEffect(() => {
    const alVolver = () => setEstado(leerHash(serie));
    addEventListener('popstate', alVolver);
    return () => removeEventListener('popstate', alVolver);
  }, [serie]);
  // "/" lleva a la pregunta desde cualquier parte, salvo si ya se está escribiendo.
  useEffect(() => {
    const atajo = (e: KeyboardEvent) => {
      if (e.key !== '/' || e.ctrlKey || e.metaKey || (e.target as HTMLElement).closest?.('input, select, textarea')) return;
      e.preventDefault();
      if (buscador.current?.offsetParent) buscador.current.focus();
      else { setAbierto(true); document.querySelector<HTMLInputElement>('.chat input')?.focus(); }
    };
    addEventListener('keydown', atajo);
    return () => removeEventListener('keydown', atajo);
  }, []);
  const ir = useCallback((v: Vista, f: Filtro) => {
    if (v === vista && mismoFiltro(f, filtro)) return;
    history.pushState(null, '', enHash(v, f, esCompleto(f, serie)));
    setEstado({ vista: v, filtro: f });
  }, [vista, filtro, serie]);
  const aplicar = useCallback((f: Filtro) => ir(vista, f), [ir, vista]);
  const explorar = (f: Filtro) => {
    ir('resumen', f);
    const suave = !matchMedia('(prefers-reduced-motion: reduce)').matches;
    scrollTo({ top: 0, behavior: suave ? 'smooth' : 'auto' });
  };

  const chat = useChat(serie, filtro, aplicar, anomalias);
  const preguntar = (t: string) => { setAbierto(true); if (t.trim()) void chat.preguntar(t); };
  const comun = { serie, filtro, perfil, episodios };

  return (
    <div className={`marco${abierto ? ' con-chat' : ''}`}>
      <div className="pagina">
        <header className="barra">
          <Vidrio className="lamina" radio={20} borde={16} fuerza={56} desenfoque={12} />
          <Marca />
          <Navegacion vista={vista} onVista={(v) => { ir(v, filtro); scrollTo({ top: 0 }); }} />
          {vista !== 'metodo' && <Periodo serie={serie} filtro={filtro} onCambio={aplicar} />}
          {!abierto && (
            <form className="buscador" onSubmit={(e) => { e.preventDefault(); preguntar(borrador); setBorrador(''); }}>
              <button type="button" onClick={() => setAbierto(true)} aria-label="Abrir a Bigote"><Rostro animo={borrador ? 'escucha' : 'quieto'} sigue /></button>
              <input ref={buscador} value={borrador} maxLength={300} onChange={(e) => setBorrador(e.target.value)} placeholder="Pregúntale a Bigote" aria-label="Pregúntale a Bigote" />
              <button type="submit" className="enviar" aria-label={borrador.trim() ? 'Enviar' : 'Abrir el asistente'}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14m-6-6 6 6-6 6" /></svg></button>
            </form>
          )}
        </header>
        <div className={`campo${vista === 'resumen' ? '' : ' corto'}`}>
          {vista === 'resumen' && (
            <>
              <Titular {...comun} onCambio={aplicar} onPreguntar={preguntar} />
              <Grafico serie={serie} filtro={filtro} anomalias={anomalias} onCambio={aplicar} />
            </>
          )}
        </div>
        <main className="cuerpo">
          {vista === 'resumen' && (
            <>
              <Metricas {...comun} />
              <Mapa serie={serie} filtro={filtro} perfil={perfil} onCambio={explorar} />
              <div className="pareja">
                <DiaTipico {...comun} />
                <Ritmo serie={serie} filtro={filtro} />
              </div>
            </>
          )}
          {vista === 'episodios' && <Episodios anomalias={anomalias} filtro={filtro} onExplorar={explorar} />}
          {vista === 'dias' && <Dias serie={serie} filtro={filtro} perfil={perfil} onExplorar={explorar} />}
          {vista === 'metodo' && <Metodo serie={serie} />}
        </main>
        <footer>RappiPulso es un proyecto para la prueba RappiMakers 2026, no un producto oficial de Rappi. Datos del 1 al 11 de febrero de 2026, hora Colombia.</footer>
      </div>
      {!abierto && (
        <button className="burbuja" onClick={() => setAbierto(true)} aria-label="Pregúntale a Bigote">
          <Vidrio className="lamina" radio={36} borde={16} fuerza={50} /><Rostro />
        </button>
      )}
      {abierto && <Chat chat={chat} filtro={filtro} serie={serie} anomalias={anomalias} onCambio={(f) => { explorar(f); if (matchMedia('(max-width: 1150px)').matches) setAbierto(false); }} onCerrar={() => setAbierto(false)} />}
    </div>
  );
}
