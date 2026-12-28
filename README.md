# RappiPulso, visibilidad de tiendas

Web para explorar el histórico de tiendas visibles (`synthetic_monitoring_visible_stores`) del 1 al 11 de febrero de 2026, con un chat que responde preguntas sobre los mismos datos y filtros.

## Ejecutar

Requiere Node 22.12 o superior. Python 3.10 o superior solo hace falta para regenerar los datos.

```bash
npm install
npm run dev       # http://localhost:5173
npm test          # pruebas de aceptación con el histórico completo
npm run build     # revisa tipos y genera dist/
npm run preview   # sirve dist/ junto con la función del chat
```

### Regenerar los datos

`public/datos/serie.json` ya viene generado. Para rehacerlo desde `../datos_privados/origen.zip`:

```bash
npm run datos     # o: python scripts/preparar_datos.py --zip RUTA
```

El script solo usa la biblioteca estándar. Se detiene con error si no encuentra 201 CSV, 69.128 muestras y 67.141 instantes únicos, o si dos archivos dan valores distintos para el mismo instante. El ZIP no se incluye en el repositorio.

## Métricas del inicio

| Métrica | Qué responde | Cómo se calcula |
|---|---|---|
| Promedio visible | ¿Cuántas tiendas se ven normalmente? | Media de las lecturas del periodo |
| Pico | ¿Hasta dónde llegó y a qué hora? | Lectura más alta |
| Tiempo bajo lo habitual | ¿Cuánto duraron los problemas? | Suma de tramos de 30 min o más por debajo del 80 % de lo habitual |
| Cobertura de datos | ¿Cuánto confiar en las cifras? | Intervalos de 10 s con lectura entre los del periodo |

## Gráficos

| Gráfico | Qué responde |
|---|---|
| Serie en el tiempo | ¿Qué pasó y cuándo? Se amplía arrastrando o eligiendo un episodio |
| Mapa de día por hora | ¿Qué horas estuvieron mejor o peor que los otros días a la misma hora? Elegir una celda la abre en la serie |
| Día típico | ¿Cómo se ve una jornada normal y en qué se aparta el día elegido? |
| Cambio por hora | ¿A qué hora suben y bajan más las tiendas visibles? Cambio neto, mediana de los días |

«Lo habitual» es la mediana de los otros días a la misma hora, en franjas de 5 min. La vista y el filtro quedan en la URL, así que se pueden compartir. Las vistas Episodios, Días y Método guardan el detalle. El mínimo no aparece: siempre cae en los bordes de captura, cerca de cero, y parecería una interrupción.

## Marca

RappiPulso sigue la forma de nombrar de Rappi. El logo es una línea de monitoreo que al latir dibuja un bigote, en guiño al suyo; está hecho desde cero (`src/componentes/Bigote.tsx`) y no copia ningún activo oficial. El proyecto no es un producto oficial de Rappi y el pie de página lo dice.

## Bigote, el asistente

Cada respuesta muestra qué entendió, la cifra, un gráfico con los mismos datos y, en «De dónde sale», el método y sus límites. Las preguntas de inicio cambian con el filtro y sus miniaturas son los gráficos reales de cada respuesta. La tecla `/` lleva a la pregunta.

Una pregunta pasa por dos etapas separadas:

1. **Interpretar.** DeepSeek la convierte en una consulta tipada (`compartido/consulta.ts`): intención, fechas, horas y poco más.
2. **Calcular.** `src/dominio/ejecutor.ts` obtiene las cifras de la serie y cita el periodo.

El modelo recibe la pregunta, los filtros y la consulta anterior. Nunca recibe la serie ni escribe cifras. DeepSeek garantiza JSON, no un esquema, así que la salida se valida en el servidor y otra vez en el navegador. Si no cumple el contrato, o el servicio falla, responde un clasificador local por reglas y el chat lo avisa.

Para activarlo, define `DEEPSEEK_API_KEY` en `pulso/.env` o en el `.env` de la carpeta superior. La clave solo se usa en el servidor. Sin ella, el chat funciona en modo local.

`npm run test:modelo` envía 23 preguntas libres a DeepSeek y comprueba cómo las interpreta. Consume saldo, una fracción de centavo de dólar.

## Desplegar en Vercel

Usa `pulso/` como directorio raíz; `vercel.json` ya define lo necesario. Antes de publicar:

- **Los datos quedan accesibles.** `serie.json` se descarga desde el navegador. Si el histórico es confidencial, activa la protección de despliegues.
- **Define `DEEPSEEK_API_KEY`** en Settings > Environment Variables. No subas el `.env`.
- **El freno de peticiones es básico.** La función admite 20 por minuto y dirección en cada instancia. Para un límite firme usa el firewall de Vercel y controla el saldo en DeepSeek.

## Decisiones

- **Sin datos no es cero.** Los huecos se sombrean, la línea se corta y un filtro sin lecturas lo dice. Hay 17 huecos internos: 10 nocturnos (aprox. 00:06 a 06:11) y 7 más cortos. La cobertura cuenta además los dos extremos del calendario.
- **Las muestras no se suman.** Cada una es una lectura del mismo conteo. Los indicadores se calculan sobre las muestras únicas; la agregación solo sirve para dibujar.
- **Caída en 10 s.** Solo compara muestras separadas exactamente por 10 segundos, nunca a través de un hueco.
- **La hora final incluye su minuto.** «20:00» llega hasta 20:00:59, de modo que 00:00 a 23:59 cubre el día entero.
- **Comparar días.** Los promedios se comparan solo en los instantes que todos los días tienen. Importa sobre todo con el 11 de febrero, que termina a las 15:00.
- **Franjas completas.** «Lo habitual» solo usa franjas de 5 min con sus 30 lecturas. Un hueco corta el episodio y se avisa que pudo durar más.
- **Límite de lo habitual.** No ajusta por día de la semana: un lunes o domingo normalmente bajo puede aparecer como episodio.
- **Caída brusca.** Bajada de 80.000 o más en 10 s; se agrupan las que están a menos de 15 min.
- **Color.** El naranja (`#ff441f`) se aproxima al de Rappi; no encontramos un código oficial publicado. En el mapa, naranja es menos de lo habitual y azul es más, con los mismos cortes a ambos lados.
- **Vidrio líquido.** Solo en lo que flota: barra, métricas, asistente, panel de fechas y lecturas de los gráficos. `src/componentes/Vidrio.tsx` refracta el fondo con un mapa de desplazamiento SVG. Solo Chromium lo admite; Safari y Firefox muestran vidrio esmerilado, y se respeta la preferencia de menos transparencia.
- **Sin causas, ciudades ni disponibilidad.** Los datos traen un único conteo agregado. El chat explica la limitación en vez de estimar.

## Estructura

```
scripts/preparar_datos.py   ZIP -> public/datos/serie.json
compartido/consulta.ts      contrato de consultas y validación
api/interpretar.ts          función de Vercel (modo modelo)
src/dominio/                serie, indicadores, patrones, anomalías, clasificador, ejecutor
src/componentes/            marca, barra, periodo, titular y métricas, gráficos, vistas de detalle y chat
pruebas/                    aceptación, chat y función
```
