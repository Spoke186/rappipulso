# RappiPulso

Dashboard para analizar la visibilidad de tiendas entre el 1 y el 11 de febrero de 2026, con un asistente que responde preguntas en español sobre los mismos datos.

**Demo:** [rappipulso.vercel.app](https://rappipulso.vercel.app)

![Dashboard de RappiPulso](docs/tablero.png)

## Funcionalidades

- Serie de tiempo con zoom y filtros por fecha y hora
- Mapa de calor por día y hora
- Día típico y cambio por hora
- Detección de periodos con menos tiendas visibles de lo habitual
- Asistente con respuestas en cifras y gráficos

## Tecnologías

React, TypeScript, Vite, Vitest, Python, DeepSeek y Vercel.

## Instalación

Requiere Node 22.12 o superior.

```bash
git clone https://github.com/Spoke186/rappipulso.git
cd rappipulso
npm install
npm run dev
```

Para usar DeepSeek en el asistente, copia `.env.example` como `.env` y define `DEEPSEEK_API_KEY`. Sin la clave, el asistente funciona con reglas locales.

| Comando | Descripción |
|---|---|
| `npm run dev` | Servidor de desarrollo |
| `npm test` | Pruebas automáticas |
| `npm run build` | Compilación de producción |
| `npm run datos -- --zip RUTA` | Regenera los datos desde el ZIP original (requiere Python 3.10) |

## Cómo funciona el asistente

1. DeepSeek convierte la pregunta en una consulta con formato fijo.
2. El servidor y el navegador validan la consulta.
3. El código calcula la respuesta a partir de los datos.

El modelo no recibe la serie de datos ni genera las cifras.

## Datos

- 67.141 lecturas únicas, una cada 10 segundos, obtenidas de 201 archivos CSV.
- Lo habitual es la mediana de los demás días a la misma hora.
- Un periodo bajo dura al menos 30 minutos por debajo del 80 % de lo habitual.
- Los intervalos sin lecturas no se cuentan como cero.
- El conteo es agregado: no permite identificar ciudades, tiendas ni causas.

## Estructura

```
api/          Función que interpreta las preguntas
compartido/   Formato y validación de las consultas
src/          Interfaz y cálculos
scripts/      Preparación de los datos
pruebas/      Pruebas automáticas
```

Proyecto desarrollado por Esteban Muñoz para la prueba RappiMakers 2026. No es un producto oficial de Rappi.
