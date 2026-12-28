import { Logo } from './Bigote';

export type Vista = 'resumen' | 'episodios' | 'dias' | 'metodo';
export const VISTAS: { id: Vista; nombre: string }[] = [
  { id: 'resumen', nombre: 'Resumen' }, { id: 'episodios', nombre: 'Episodios' },
  { id: 'dias', nombre: 'Días' }, { id: 'metodo', nombre: 'Método' },
];

export const Marca = () => <span className="marca"><Logo />RappiPulso</span>;

export function Navegacion({ vista, onVista }: { vista: Vista; onVista: (v: Vista) => void }) {
  return (
    <nav className="navegacion" aria-label="Vistas">
      {VISTAS.map((v) => (
        <button key={v.id} aria-current={vista === v.id ? 'page' : undefined} onClick={() => onVista(v.id)}>{v.nombre}</button>
      ))}
    </nav>
  );
}
