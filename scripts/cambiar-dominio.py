#!/usr/bin/env python3
"""Cambia el dominio público del sitio: autopartschile.cl -> desarmaduriasaravia.cl (preparado el 03-12-2026).

NO correr hasta que:
  1. Emir compró desarmaduriasaravia.cl (NIC Chile) y apuntó el DNS a Netlify.
  2. En Netlify, desarmaduriasaravia.cl quedó como dominio principal y autopartschile.cl como alias
     (Netlify redirige solo el alias con 301, conservando la ruta).
  3. El certificado HTTPS del dominio nuevo está activo (https://desarmaduriasaravia.cl abre sin aviso).

Uso:
  python3 scripts/cambiar-dominio.py            -> solo muestra qué cambiaría (no toca nada)
  python3 scripts/cambiar-dominio.py --aplicar  -> hace el cambio

Qué cambia: canonical, og:url, JSON-LD, sitemap, robots, llms.txt y las funciones que arman páginas
(ficha de repuesto, vehículo, modelo, feed de Google, IndexNow, llms-full).

Qué NO cambia, a propósito:
  - Correos (contacto@autopartschile.cl sigue funcionando; el correo es aparte del sitio).
  - Pagos y logins (Webpay, Mercado Pago, Mercado Libre, WhatsApp/Meta): siguen con autopartschile.cl,
    que seguirá funcionando como alias. Se cambian uno por uno, cada uno con una compra o conexión de prueba.
  - Panel /admin, documentos internos y migraciones viejas.
"""
import glob
import os
import re
import sys

VIEJO = 'autopartschile.cl'
NUEVO = 'desarmaduriasaravia.cl'
RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

ARCHIVOS = sorted(glob.glob(os.path.join(RAIZ, '*.html'))) + [os.path.join(RAIZ, f) for f in (
    'sitemap.xml', 'robots.txt', 'llms.txt',
    'netlify/functions/feed.js', 'netlify/functions/google-reviews.js', 'netlify/functions/indexnow-diario.js',
    'netlify/functions/llms-full.js', 'netlify/functions/modelo.js', 'netlify/functions/repuesto.js',
    'netlify/functions/sitemap-repuestos.js', 'netlify/functions/vehiculo.js',
)]

# https://(www.)autopartschile.cl  y  autopartschile.cl suelto en texto. Nunca un correo (@autopartschile.cl).
PATRON = re.compile(r'https?://(?:www\.)?autopartschile\.cl|(?<![@\w.-])(?:www\.)?autopartschile\.cl(?![\w-])')


def reemplazo(m):
    return 'https://' + NUEVO if m.group(0).startswith('http') else NUEVO


def main():
    aplicar = '--aplicar' in sys.argv
    total = 0
    for f in ARCHIVOS:
        if not os.path.exists(f):
            continue
        s = open(f, encoding='utf-8').read()
        nuevo, n = PATRON.subn(reemplazo, s)
        if not n:
            continue
        total += n
        print('%4d  %s' % (n, os.path.relpath(f, RAIZ)))
        if aplicar:
            open(f, 'w', encoding='utf-8').write(nuevo)
    print('\n%d cambios en total. %s' % (total, 'APLICADO.' if aplicar else 'Nada se tocó (agrega --aplicar para hacerlo).'))


if __name__ == '__main__':
    main()
