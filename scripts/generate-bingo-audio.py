#!/usr/bin/env python3
"""
Script de preparación previa (requiere internet al ejecutarse) que genera
los 100 archivos MP3 locales (001.mp3 .. 100.mp3) con la voz es-MX-DaliaNeural
para operación 100% sin internet durante el Bingo.
"""
import argparse
import asyncio
import os
import sys
from pathlib import Path

import edge_tts

VOICE = "es-MX-DaliaNeural"
MIN_BYTES = 2048
PAUSE_SEC = 0.35
MAX_RETRIES = 5

SPANISH_NUMBERS = {
    1: "uno", 2: "dos", 3: "tres", 4: "cuatro", 5: "cinco",
    6: "seis", 7: "siete", 8: "ocho", 9: "nueve", 10: "diez",
    11: "once", 12: "doce", 13: "trece", 14: "catorce", 15: "quince",
    16: "dieciséis", 17: "diecisiete", 18: "dieciocho", 19: "diecinueve", 20: "veinte",
    21: "veintiuno", 22: "veintidós", 23: "veintitrés", 24: "veinticuatro", 25: "veinticinco",
    26: "veintiséis", 27: "veintisiete", 28: "veintiocho", 29: "veintinueve", 30: "treinta",
    31: "treinta y uno", 32: "treinta y dos", 33: "treinta y tres", 34: "treinta y cuatro", 35: "treinta y cinco",
    36: "treinta y seis", 37: "treinta y siete", 38: "treinta y ocho", 39: "treinta y nueve", 40: "cuarenta",
    41: "cuarenta y uno", 42: "cuarenta y dos", 43: "cuarenta y tres", 44: "cuarenta y cuatro", 45: "cuarenta y cinco",
    46: "cuarenta y seis", 47: "cuarenta y siete", 48: "cuarenta y ocho", 49: "cuarenta y nueve", 50: "cincuenta",
    51: "cincuenta y uno", 52: "cincuenta y dos", 53: "cincuenta y tres", 54: "cincuenta y cuatro", 55: "cincuenta y cinco",
    56: "cincuenta y seis", 57: "cincuenta y siete", 58: "cincuenta y ocho", 59: "cincuenta y nueve", 60: "sesenta",
    61: "sesenta y uno", 62: "sesenta y dos", 63: "sesenta y tres", 64: "sesenta y cuatro", 65: "sesenta y cinco",
    66: "sesenta y seis", 67: "sesenta y siete", 68: "sesenta y ocho", 69: "sesenta y nueve", 70: "setenta",
    71: "setenta y uno", 72: "setenta y dos", 73: "setenta y tres", 74: "setenta y cuatro", 75: "setenta y cinco",
    76: "setenta y seis", 77: "setenta y siete", 78: "setenta y ocho", 79: "setenta y nueve", 80: "ochenta",
    81: "ochenta y uno", 82: "ochenta y dos", 83: "ochenta y tres", 84: "ochenta y cuatro", 85: "ochenta y cinco",
    86: "ochenta y seis", 87: "ochenta y siete", 88: "ochenta y ocho", 89: "ochenta y nueve", 90: "noventa",
    91: "noventa y uno", 92: "noventa y dos", 93: "noventa y tres", 94: "noventa y cuatro", 95: "noventa y cinco",
    96: "noventa y seis", 97: "noventa y siete", 98: "noventa y ocho", 99: "noventa y nueve", 100: "cien",
}


async def generate_one(n: int, out_dir: Path, force: bool) -> bool:
    target = out_dir / f"{n:03d}.mp3"
    if not force and target.exists() and target.stat().st_size > MIN_BYTES:
        return True

    text = SPANISH_NUMBERS[n]
    tmp_path = out_dir / f"{n:03d}.mp3.tmp"

    for attempt in range(1, MAX_RETRIES + 1):
        try:
            comm = edge_tts.Communicate(text, VOICE)
            await comm.save(str(tmp_path))
            size = tmp_path.stat().st_size if tmp_path.exists() else 0
            if size <= MIN_BYTES:
                raise RuntimeError(f"Archivo demasiado pequeño ({size} bytes)")
            os.replace(tmp_path, target)
            return True
        except Exception as exc:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
            wait = 2 ** (attempt - 1)
            print(f"[!] Error generando {n:03d}.mp3 (intento {attempt}/{MAX_RETRIES}): {exc}. Reintentando en {wait}s...", flush=True)
            if attempt < MAX_RETRIES:
                await asyncio.sleep(wait)
    return False


async def main() -> int:
    parser = argparse.ArgumentParser(description="Genera 100 audios MP3 del Bingo con es-MX-DaliaNeural")
    parser.add_argument("--force", action="store_true", help="Regenera incluso los archivos ya existentes >2 KB")
    args = parser.parse_args()

    root_dir = Path(__file__).resolve().parent.parent
    out_dir = root_dir / "server" / "assets" / "audio" / "bingo"
    out_dir.mkdir(parents=True, exist_ok=True)

    print(f"Generando audios 001.mp3–100.mp3 con {VOICE} en {out_dir}...", flush=True)
    generated = 0
    skipped = 0
    failed = []

    for n in range(1, 101):
        target = out_dir / f"{n:03d}.mp3"
        already_valid = not args.force and target.exists() and target.stat().st_size > MIN_BYTES
        if already_valid:
            skipped += 1
            continue
        ok = await generate_one(n, out_dir, args.force)
        if ok:
            generated += 1
            if generated % 10 == 0 or n == 100:
                print(f"  Progreso: {n}/100 (generados: {generated}, omitidos: {skipped})", flush=True)
            await asyncio.sleep(PAUSE_SEC)
        else:
            failed.append(n)

    # Validación final estricta
    missing_or_small = []
    for n in range(1, 101):
        f = out_dir / f"{n:03d}.mp3"
        if not f.exists() or f.stat().st_size <= MIN_BYTES:
            missing_or_small.append(n)

    print(f"\nResumen: {100 - len(missing_or_small)}/100 válidos (> {MIN_BYTES} B). Nuevos: {generated}, Existentes: {skipped}.")
    if failed or missing_or_small:
        print(f"ERROR: faltan o están incompletos los números: {missing_or_small}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
