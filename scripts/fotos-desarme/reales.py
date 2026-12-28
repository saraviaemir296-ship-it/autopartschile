#!/usr/bin/env python3
"""Fotos reales sin editar para la galería web de un vehículo (pedido de Emir 28-12: "más real, sin tanto edit, mejor calidad").

Solo endereza (EXIF), pixela patentes/papeles (cajas 'tapar' del JSON del auto), reescala sin recortar y guarda SIN metadatos
(el EXIF del celular trae GPS). Nada de fondo, color ni retoque. Salida: img/repuestos/<carpeta>/real/<slug>-real-NN.jpg
(lado largo 2000 px) + -m.webp (1200) + -t.webp (480).

Uso: python3 scripts/fotos-desarme/reales.py autos/dfsk500.json --fotos /ruta/originales
"""
import os, sys, json, argparse
from PIL import Image, ImageOps, ImageFilter

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))


def pixelar(im, cajas):
    for (x1, y1, x2, y2) in cajas:
        x1, y1, x2, y2 = max(0, x1), max(0, y1), min(im.width, x2), min(im.height, y2)
        z = im.crop((x1, y1, x2, y2))
        z = z.resize((max(1, (x2 - x1) // 14), max(1, (y2 - y1) // 14))).resize(z.size, Image.NEAREST).filter(ImageFilter.GaussianBlur(4))
        im.paste(z, (x1, y1))
    return im


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('auto'); ap.add_argument('--fotos', required=True)
    o = ap.parse_args()
    ruta = o.auto if os.path.isabs(o.auto) else os.path.join(os.path.dirname(__file__), o.auto)
    a = json.load(open(ruta))
    dst = f"{REPO}/img/repuestos/{a['carpeta']}/real"; os.makedirs(dst, exist_ok=True)
    salida = []
    for n, foto in enumerate([f for f in a['fotos'] if f.get('real', True)], 1):
        im = ImageOps.exif_transpose(Image.open(os.path.join(o.fotos, foto['archivo']))).convert('RGB')
        pixelar(im, foto.get('tapar', []))
        base = f"{dst}/{a['slug']}-real-{n:02d}"
        g = im.copy(); g.thumbnail((2000, 2000), Image.LANCZOS)
        g.save(base + '.jpg', quality=86, optimize=True, progressive=True)  # sin exif=: no se copia el EXIF/GPS
        m = im.copy(); m.thumbnail((1200, 1200), Image.LANCZOS); m.save(base + '-m.webp', quality=84)
        t = im.copy(); t.thumbnail((480, 480), Image.LANCZOS); t.save(base + '-t.webp', quality=80)
        salida.append(os.path.relpath(base + '.jpg', REPO))
    print(json.dumps(salida, indent=1))


if __name__ == '__main__':
    main()
