import { readFileSync } from 'node:fs';
import { decodificar } from '../src/dominio/serie';
export const serie = decodificar(JSON.parse(readFileSync('public/datos/serie.json', 'utf8')));
