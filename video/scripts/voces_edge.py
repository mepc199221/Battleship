"""Sintetiza las frases del guion con edge-tts (servicio de lectura en voz alta de Microsoft Edge; sin cuenta ni clave).
Advertencia: es un servicio NO oficial para terceros; vale para una demo personal. Para uso comercial use Azure AI Speech.
Uso: python voces_edge.py frases.json carpeta_salida voz1 voz2 ...   (escribe carpeta/<voz>/<id>.mp3; omite lo ya generado)"""
import asyncio
import json
import os
import sys
from pathlib import Path

import edge_tts

# Los huecos del guion son ajustados (el video base es fijo): las voces neuronales hablan más despacio que SAPI, así que se pide +20 %
# al servicio y después ffmpeg aplica atempo (máx. +20 %) solo si la frase aún no cabe.
RATE = os.environ.get("VOZ_RATE", "+20%")
RATE_VOZ = {"es-PE-AlexNeural": "+30%", "es-VE-PaolaNeural": "+30%"}  # voces más pausadas: necesitan más velocidad para caber en su hueco


async def una(sem, voz, f, destino):
    if destino.exists() and destino.stat().st_size > 1000:
        return
    async with sem:
        for intento in range(1, 6):
            try:
                await edge_tts.Communicate(f["voz"], voz, rate=RATE_VOZ.get(voz, RATE)).save(str(destino))
                if destino.stat().st_size > 1000:
                    return
            except Exception as e:  # red, límite del servicio...
                print(f"  reintento {intento} ({voz}/{f['id']}): {e}", file=sys.stderr)
            await asyncio.sleep(1.5 * intento)
        raise SystemExit(f"edge-tts falló para {voz}/{f['id']} tras 5 intentos (¿sin red?)")


async def main():
    frases = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    salida = Path(sys.argv[2])
    sem = asyncio.Semaphore(4)
    tareas = []
    for voz in sys.argv[3:]:
        (salida / voz).mkdir(parents=True, exist_ok=True)
        tareas += [una(sem, voz, f, salida / voz / f"{f['id']}.mp3") for f in frases]
    await asyncio.gather(*tareas)
    print(f"{len(tareas)} frases listas")


asyncio.run(main())
