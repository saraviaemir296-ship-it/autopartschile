#!/usr/bin/env python3
"""Genera versiones livianas WebP de las fotos de img/ para que carguen rápido.

Por cada foto.jpg|jpeg|png crea, si no existen:
  foto-t.webp  (480 px, para tarjetas y grillas)
  foto-m.webp  (1000 px, para la foto grande de la ficha)
Uso: python3 scripts/miniaturas.py   (solo crea las que faltan)
"""
import os, re, sys
from PIL import Image, ImageOps

RAIZ = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'img')
SALTAR = re.compile(r'(logo|icon|favicon|emblema|-t\.webp$|-m\.webp$)', re.I)
TAM = (('t', 480, 70), ('m', 1000, 74))

def main():
    hechas = 0
    for d, _, fs in os.walk(RAIZ):
        for f in fs:
            if not f.lower().endswith(('.jpg', '.jpeg', '.png')) or SALTAR.search(f):
                continue
            src = os.path.join(d, f)
            base = os.path.splitext(src)[0]
            faltan = [(s, w, q) for s, w, q in TAM if not os.path.exists(f'{base}-{s}.webp')]
            if not faltan:
                continue
            try:
                im = ImageOps.exif_transpose(Image.open(src))
                im = im.convert('RGBA' if im.mode in ('RGBA', 'LA', 'P') else 'RGB')
            except Exception as e:
                print('omitida', src, e, file=sys.stderr)
                continue
            for s, w, q in faltan:
                t = im.copy()
                t.thumbnail((w, w * 2))
                t.save(f'{base}-{s}.webp', 'WEBP', quality=q, method=5)
                hechas += 1
    print('miniaturas creadas:', hechas)

if __name__ == '__main__':
    main()
