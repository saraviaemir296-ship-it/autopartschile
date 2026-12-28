"""Portada del listado "Vehículos en desarme": el auto real recortado sobre fondo de estudio, sin textos encima.

Emir (28-12-2026): la foto principal de cada auto en el listado va editada, estilo Desarmaduría Ipar.
La galería de la ficha sigue mostrando primero las fotos reales sin editar.
No se retoca el auto: daños y choques se ven igual; solo cambia el fondo y va el aviso
"Foto real del vehículo · fondo editado".

Uso: python3 scripts/fotos-desarme/portada.py autos/<auto>.json --fotos <dir> --toma 03-lateral
Sale img/repuestos/<carpeta>/<slug>-00-portada.jpg (1200x900) + -m.webp (1000x750) + -t.webp (480x360).
Encuadre pensado para el recorte de la tarjeta: celular (~1,2:1) y PC (hasta ~1,6:1) no cortan el auto ni el aviso.
"""
import argparse, json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import generar as g
from PIL import Image, ImageDraw, ImageFont

W, H, PISO = 1200, 900, 735


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('config'); ap.add_argument('--fotos', required=True); ap.add_argument('--toma', required=True)
    o = ap.parse_args(); g.FOTOS = o.fotos
    cfg = o.config if os.path.exists(o.config) else os.path.join(os.path.dirname(__file__), o.config)
    a = json.load(open(cfg))
    p = [x for x in a['fotos'] if x['nombre'] == o.toma and x.get('pieza') is None]
    if not p: sys.exit('No hay toma de auto completo llamada ' + o.toma)
    p = p[0]
    lz = g.estudio(p['archivo'], p.get('tapar', []), p.get('roi'), p.get('techo', []), W, H, 960, 560, PISO).convert('RGB')
    d = ImageDraw.Draw(lz); fnt = ImageFont.truetype(os.path.join(g.CACHE, 'barlow600.ttf'), 24)
    t = 'Foto real del vehículo · fondo editado'; w = d.textlength(t, font=fnt)
    d.text(((W - w) / 2, 790), t, font=fnt, fill=(200, 200, 206))
    dst = os.path.join(g.REPO, 'img/repuestos', a['carpeta']); os.makedirs(dst, exist_ok=True)
    base = f"{dst}/{a['slug']}-00-portada"
    lz.save(base + '.jpg', quality=86, optimize=True, progressive=True)
    lz.resize((1000, 750), Image.LANCZOS).save(base + '-m.webp', quality=84)
    lz.resize((480, 360), Image.LANCZOS).save(base + '-t.webp', quality=82)
    print(base + '.jpg')


if __name__ == '__main__':
    main()
