"""Convierte el ZIP de AVAILABILITY en public/datos/serie.json.

Solo usa la biblioteca estándar. El resultado es reproducible: con el mismo ZIP
se genera siempre el mismo archivo, byte a byte.

Uso (desde pulso/):  python scripts/preparar_datos.py [--zip RUTA] [--salida RUTA]
"""
import argparse
import csv
import io
import json
import re
import sys
import zipfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

PULSO = Path(__file__).resolve().parent.parent
COLOMBIA = timezone(timedelta(hours=-5))
METRICA = "synthetic_monitoring_visible_stores"
PASO = 10  # segundos entre muestras
ESPERADO = {"archivos": 201, "muestras": 69_128, "unicas": 67_141}

MESES = {m: i for i, m in enumerate(
    "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(), start=1)}
FECHA = re.compile(
    r"^\w{3} (\w{3}) (\d{2}) (\d{4}) (\d{2}):(\d{2}):(\d{2}) GMT([+-])(\d{2})(\d{2})")


def leer_fecha(texto: str) -> datetime:
    """'Wed Feb 11 2026 13:59:40 GMT-0500 (hora...)' -> datetime en hora Colombia."""
    m = FECHA.match(texto)
    if not m:
        raise ValueError(f"Fecha con formato inesperado: {texto!r}")
    mes, dia, anio, h, mi, s, signo, oh, om = m.groups()
    desfase = timedelta(hours=int(oh), minutes=int(om)) * (1 if signo == "+" else -1)
    local = datetime(int(anio), MESES[mes], int(dia), int(h), int(mi), int(s),
                     tzinfo=timezone(desfase))
    return local.astimezone(COLOMBIA)


def leer_zip(ruta: Path):
    valores: dict[datetime, int] = {}
    archivos = muestras = 0
    conflictos = []
    with zipfile.ZipFile(ruta) as z:
        for nombre in sorted(z.namelist()):
            if nombre.startswith("__MACOSX") or not nombre.lower().endswith(".csv"):
                continue
            filas = list(csv.reader(io.StringIO(z.read(nombre).decode("utf-8-sig"))))
            if len(filas) != 2 or len(filas[0]) != len(filas[1]):
                raise ValueError(f"{nombre}: se esperaban dos filas del mismo largo")
            if filas[1][1] != METRICA:
                raise ValueError(f"{nombre}: métrica inesperada {filas[1][1]!r}")
            archivos += 1
            for encabezado, crudo in zip(filas[0][4:], filas[1][4:]):
                numero = float(crudo)
                if not numero.is_integer():
                    raise ValueError(f"{nombre}: valor no entero {crudo!r}")
                instante, valor = leer_fecha(encabezado), int(numero)
                muestras += 1
                if valores.setdefault(instante, valor) != valor:
                    conflictos.append((instante, valores[instante], valor))
    return valores, archivos, muestras, conflictos


def en_tramos(valores: dict[datetime, int]):
    """Tramos continuos cada 10 s. 'd' guarda el primer valor y luego diferencias."""
    tramos = []
    anterior = None
    for instante in sorted(valores):
        valor = valores[instante]
        if anterior and (instante - anterior[0]).total_seconds() == PASO:
            tramos[-1]["d"].append(valor - anterior[1])
        else:
            tramos.append({"inicio": instante.isoformat(), "d": [valor]})
        anterior = (instante, valor)
    return tramos


def main() -> int:
    p = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    p.add_argument("--zip", type=Path, default=PULSO.parent / "datos_privados" / "origen.zip")
    p.add_argument("--salida", type=Path, default=PULSO / "public" / "datos" / "serie.json")
    a = p.parse_args()

    valores, archivos, muestras, conflictos = leer_zip(a.zip)
    obtenido = {"archivos": archivos, "muestras": muestras, "unicas": len(valores)}
    if conflictos:
        print(f"ERROR: {len(conflictos)} instantes con valores distintos, "
              f"p. ej. {conflictos[0]}", file=sys.stderr)
        return 1
    if obtenido != ESPERADO:
        print(f"ERROR: conteos {obtenido}, se esperaba {ESPERADO}", file=sys.stderr)
        return 1

    tramos = en_tramos(valores)
    salida = {"metrica": METRICA, "zona": "America/Bogota", "paso": PASO,
              **obtenido, "tramos": tramos}
    a.salida.parent.mkdir(parents=True, exist_ok=True)
    a.salida.write_text(json.dumps(salida, separators=(",", ":")), encoding="utf-8")
    print(f"OK: {archivos} CSV, {muestras} muestras, {len(valores)} instantes únicos, "
          f"0 conflictos, {len(tramos)} tramos")
    print(f"    {min(valores).isoformat()} -> {max(valores).isoformat()}")
    print(f"    {a.salida} ({a.salida.stat().st_size / 1024:.0f} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
