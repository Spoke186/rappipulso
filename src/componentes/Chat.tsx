import { useEffect, useMemo, useRef, useState } from 'react';
import { validarConsulta, type Consulta, type Contexto, type Intencion } from '../../compartido/consulta';
import type { Anomalia } from '../dominio/anomalias';
import { clasificar } from '../dominio/clasificador';
import { ejecutar, type Respuesta } from '../dominio/ejecutor';
import { describirFiltro, errorDeFiltro, esCompleto, filtroCompleto, type Filtro, type Serie } from '../dominio/serie';
import { diaLargo } from '../dominio/tiempo';
import { Rostro, type Animo } from './Bigote';
import { Evidencia } from './Evidencia';
import { Vidrio } from './Vidrio';

type Modo = 'modelo' | 'local';
interface Mensaje { id: number; pregunta: string; respuesta: Respuesta | null; intencion: Intencion | null; respaldo: boolean }

async function consultarModelo(pregunta: string, contexto: Contexto): Promise<Consulta | null> {
  try {
    const r = await fetch('/api/interpretar', {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ pregunta, contexto }), signal: AbortSignal.timeout(12_000),
    });
    if (!r.ok) return null;
    // Se valida otra vez en el navegador antes de ejecutar nada.
    return validarConsulta((await r.json())?.consulta);
  } catch {
    return null;
  }
}

export function useChat(serie: Serie, filtro: Filtro, aplicar: (f: Filtro) => void, anomalias: Anomalia[]) {
  const [mensajes, setMensajes] = useState<Mensaje[]>([]);
  const [modo, setModo] = useState<Modo>('local');
  const hilo = useRef<{ anterior: Consulta | null; instante: string | null }>({ anterior: null, instante: null });
  const ocupado = useRef(false);
  const siguiente = useRef(1);
  const vigente = useRef({ filtro, aplicar });
  vigente.current = { filtro, aplicar };

  useEffect(() => {
    fetch('/api/interpretar')
      .then((r) => (r.ok && r.headers.get('content-type')?.includes('json') ? r.json() : null))
      .then((d) => { if (d?.modo === 'modelo') setModo('modelo'); })
      .catch(() => {});
  }, []);

  const preguntar = async (texto: string) => {
    const pregunta = texto.trim().slice(0, 300);
    if (!pregunta || ocupado.current) return;
    ocupado.current = true;
    const id = siguiente.current++;
    setMensajes((m) => [...m, { id, pregunta, respuesta: null, intencion: null, respaldo: false }]);

    const activo = vigente.current.filtro;
    const contexto: Contexto = {
      filtro: errorDeFiltro(activo) ? filtroCompleto(serie) : activo,
      anterior: hilo.current.anterior, instanteAnterior: hilo.current.instante,
    };
    let consulta = modo === 'modelo' ? await consultarModelo(pregunta, contexto) : null;
    const respaldo = modo === 'modelo' && !consulta;
    consulta ??= clasificar(pregunta, contexto, serie.dias);

    const respuesta = ejecutar(consulta, serie, contexto.filtro, anomalias);
    if (respuesta.estado !== 'rechazo') hilo.current.anterior = consulta;
    if (respuesta.instante !== null) hilo.current.instante = new Date(respuesta.instante * 1000).toISOString().slice(0, 19);
    if (respuesta.filtro) vigente.current.aplicar(respuesta.filtro);
    setMensajes((m) => m.map((x) => (x.id === id ? { ...x, respuesta, intencion: consulta.intencion, respaldo } : x)));
    ocupado.current = false;
  };
  return { mensajes, modo, preguntar };
}

interface Props {
  chat: ReturnType<typeof useChat>; filtro: Filtro; serie: Serie; anomalias: Anomalia[];
  onCambio: (f: Filtro) => void; onCerrar: () => void;
}

const LEIDO: Record<Intencion, string> = {
  maximo: 'Pico', minimo: 'Mínimo', promedio: 'Promedio', caidas: 'Caídas', subidas: 'Subidas', cobertura: 'Cobertura',
  comparar: 'Comparar', resumen: 'Resumen', valor: 'Un momento exacto', episodios: 'Episodios', desviacion: 'Frente a lo habitual',
  ritmo: 'Ritmo por hora', explicar: 'Definición', no_soportada: '',
};

/** Las preguntas de inicio cambian con el tablero, y su miniatura es el gráfico real de la respuesta. */
function useInicio(serie: Serie, filtro: Filtro, anomalias: Anomalia[]) {
  return useMemo(() => {
    const f = errorDeFiltro(filtro) ? filtroCompleto(serie) : filtro;
    const unDia = f.desde === f.hasta;
    const otro = f.desde === '2026-02-06' ? '2026-02-05' : '2026-02-06';
    const xs = unDia
      ? [`¿Qué pasó el ${diaLargo(f.desde)}?`, '¿Cuál fue la mayor caída?', `Compara el ${Number(f.desde.slice(8))} y el ${Number(otro.slice(8))} de febrero`, '¿Qué huecos hay en los datos?']
      : ['¿Qué debería investigar primero?', '¿A qué hora se conectan más tiendas?', 'Compara el 6 y el 10 de febrero', '¿Cuál fue el pico?'];
    return xs.map((texto) => ({
      texto, dibujo: ejecutar(clasificar(texto, { filtro: f, anterior: null, instanteAnterior: null }, serie.dias), serie, f, anomalias).dibujo,
    }));
  }, [serie, filtro, anomalias]);
}

export function Chat({ chat, filtro, serie, anomalias, onCambio, onCerrar }: Props) {
  const [texto, setTexto] = useState('');
  const entrada = useRef<HTMLInputElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const { mensajes, modo, preguntar } = chat;
  const esperando = mensajes.some((m) => !m.respuesta);
  const inicio = useInicio(serie, filtro, anomalias);
  const animo: Animo = esperando ? 'piensa' : texto ? 'escucha' : mensajes.length ? 'responde' : 'quieto';

  useEffect(() => { entrada.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const ultimo = lista.current?.querySelector('.mensaje:last-child') as HTMLElement | null;
    if (ultimo && lista.current) lista.current.scrollTop = ultimo.offsetTop - 12;
  }, [mensajes]);

  return (
    <aside className="chat" aria-label="Bigote, asistente de datos" onKeyDown={(e) => { if (e.key === 'Escape') onCerrar(); }}>
      <Vidrio className="lamina" radio={28} borde={26} fuerza={90} desenfoque={7} />
      <header className={mensajes.length ? '' : 'grande'}>
        <Rostro key={mensajes.length && !esperando ? mensajes.length : 'r'} animo={animo} sigue />
        <div>
          <h2>{mensajes.length ? 'Bigote' : 'Hola, soy Bigote'}</h2>
          <p role="status">{esperando ? 'Entendiendo tu pregunta' : mensajes.length ? (modo === 'modelo' ? 'DeepSeek interpreta, el código calcula' : 'Modo local: interpreto por reglas, sin IA') : 'Vigilo las tiendas visibles. Pregúntame con tus palabras.'}</p>
        </div>
        <button className="cerrar" onClick={onCerrar} aria-label="Cerrar a Bigote"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" /></svg></button>
      </header>

      <div className="mensajes" ref={lista} role="log" aria-live="polite" tabIndex={0} aria-label="Conversación">
        {!mensajes.length && (
          <div className="inicio">
            {inicio.map((q) => (
              <button key={q.texto} onClick={() => void preguntar(q.texto)}>
                {q.dibujo && <Evidencia serie={serie} dibujo={q.dibujo} mini />}
                <span>{q.texto}</span>
              </button>
            ))}
          </div>
        )}
        {mensajes.map((m, i) => (
          <div className="mensaje" key={m.id}>
            <p className="pregunta">{m.pregunta}</p>
            {m.respuesta ? (
              <Contestacion m={m} r={m.respuesta} serie={serie} ultima={i === mensajes.length - 1} onCambio={onCambio} onPreguntar={preguntar} />
            ) : (
              <svg className="latido" viewBox="0 0 300 44" role="img" aria-label="Interpretando"><path pathLength={1} d="M0 26H96C104 26 110 22 116 14C124 4 140 6 146 18L150 32L154 18C160 6 176 4 184 14C190 22 196 26 204 26H300" /></svg>
            )}
          </div>
        ))}
      </div>

      <form onSubmit={(e) => { e.preventDefault(); if (texto.trim() && !esperando) { void preguntar(texto); setTexto(''); } }}>
        <p className="alcance">
          <span>Miro {errorDeFiltro(filtro) ? 'todo el histórico' : describirFiltro(filtro, false)}</span>
          {!esCompleto(filtro, serie) && <button type="button" className="enlace" onClick={() => onCambio(filtroCompleto(serie))}>Mirar todo</button>}
        </p>
        <div className="caja-texto">
          <input ref={entrada} value={texto} maxLength={300} onChange={(e) => setTexto(e.target.value)} placeholder={mensajes.length ? 'Sigue preguntando' : 'Escribe tu pregunta'} aria-label="Escribe tu pregunta" />
          <button type="submit" disabled={!texto.trim() || esperando} aria-label="Enviar"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m-6 6 6-6 6 6" /></svg></button>
        </div>
      </form>
    </aside>
  );
}

function Contestacion({ m, r, serie, ultima, onCambio, onPreguntar }: {
  m: Mensaje; r: Respuesta; serie: Serie; ultima: boolean; onCambio: (f: Filtro) => void; onPreguntar: (t: string) => Promise<void>;
}) {
  return (
    <div className={`respuesta ${r.estado}`}>
      {m.intencion && LEIDO[m.intencion] && <p className="leido">Entendí: <b>{LEIDO[m.intencion]}</b>{r.periodo && `, ${r.periodo.replace(/ de 20\d\d/, '')}`}</p>}
      <p className="respuesta-titulo">{r.titulo}</p>
      {r.dibujo && <Evidencia serie={serie} dibujo={r.dibujo} />}
      <p>{r.texto}</p>
      {r.filas && (
        <ul>
          {r.filas.map((f) => {
            const c = <><span>{f.etiqueta}{f.detalle && <small>{f.detalle}</small>}</span><b>{f.valor}</b>{f.peso !== undefined && <i className="peso" style={{ width: `${Math.max(2, f.peso * 100)}%` }} />}</>;
            return <li key={f.etiqueta}>{f.filtro ? <button onClick={() => onCambio(f.filtro!)} title="Ver en el tablero">{c}</button> : <div>{c}</div>}</li>;
          })}
        </ul>
      )}
      {r.accion && <button className="boton oscuro" onClick={() => onCambio(r.accion!.filtro)}>Verlo en el tablero</button>}
      {(r.notas.length > 0 || m.respaldo) && (
        <details open={r.estado !== 'ok' || m.respaldo}>
          <summary>De dónde sale</summary>
          {r.notas.map((n) => <p key={n}>{n}</p>)}
          {m.respaldo && <p>No pude usar el modelo; interpreté la pregunta con el modo local.</p>}
        </details>
      )}
      {ultima && r.sugerencias.length > 0 && <div className="sugerencias">{r.sugerencias.map((x) => <button key={x} onClick={() => void onPreguntar(x)}>{x}</button>)}</div>}
    </div>
  );
}
