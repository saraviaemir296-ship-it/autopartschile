#!/usr/bin/env python3
"""Plantilla oficial de fotos de vehículos en desarme (aprobada por Emir el 28-12-2026).

Auto completo -> recorte sobre fondo de estudio (el auto NO se retoca) con aviso "fondo editado".
Primeros planos -> foto real. Ambos con la ficha negra: logo de la marca, datos con íconos del
sitio, WhatsApp, QR de WhatsApp, envíos y pagos.

Uso:
  python3 scripts/fotos-desarme/generar.py autos/asx.json --fotos /ruta/fotos [--salida DIR] [--repo]
  --repo copia la galería web a img/repuestos/<carpeta>/ (jpg + -m.webp 1000 + -t.webp 480)
Requisitos: pip install pillow cairosvg fonttools brotli qrcode "rembg[cpu]" zxing-cpp ; npm en el PATH.
"""
import os, re, io, sys, json, glob, argparse, subprocess, tarfile, urllib.parse
import cairosvg
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageOps, ImageEnhance, ImageChops

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
CACHE = os.path.expanduser('~/.cache/saravia-fotos')
ROJO, BLANCO = (216, 0, 2), (255, 255, 255)
FMT = {'web': (1500, 1000), 'ig': (1080, 1350), 'fb': (1179, 2556)}
NOTA = 'Foto real del vehículo · fondo editado'
MARCAS = {  # color oficial (simple-icons); agregar marcas nuevas aquí
    'MITSUBISHI': ('mitsubishi', '#E60012'), 'SUZUKI': ('suzuki', '#E30613'), 'KIA': ('kia', '#05141F'),
    'HYUNDAI': ('hyundai', '#002C5E'), 'CHEVROLET': ('chevrolet', '#CD9834'), 'PEUGEOT': ('peugeot', '#000000'),
}
FOTOS = ''


def preparar():
    """Fuentes, logo e íconos de marcas en caché (una vez)."""
    os.makedirs(CACHE, exist_ok=True)
    from fontTools.ttLib import TTFont
    for peso in ('600', '700'):
        dst = f'{CACHE}/barlow{peso}.ttf'
        if not os.path.exists(dst):
            t = TTFont(f'{REPO}/fonts/barlow-condensed-latin-{peso}-normal.woff2'); t.flavor = None; t.save(dst)
    if not os.path.exists(f'{CACHE}/logo.png'):
        cairosvg.svg2png(url=f'{REPO}/img/logo/desarmaduria-saravia.svg', write_to=f'{CACHE}/logo.png', output_width=900)
    if not os.path.isdir(f'{CACHE}/si/package/icons'):
        os.makedirs(f'{CACHE}/si', exist_ok=True)
        subprocess.run(['npm', 'pack', 'simple-icons@13', '--silent'], cwd=f'{CACHE}/si', check=True)
        with tarfile.open(glob.glob(f'{CACHE}/si/simple-icons-*.tgz')[0]) as tf: tf.extractall(f'{CACHE}/si')


preparar()
F6, F7 = f'{CACHE}/barlow600.ttf', f'{CACHE}/barlow700.ttf'
LOGO = Image.open(f'{CACHE}/logo.png').convert('RGBA')
SVG = open(f'{REPO}/img/i.svg').read()


def mascara(archivo, roi=None):
    """Recorte del auto con rembg birefnet-general, en caché. Usa mucha memoria: una foto a la vez.
    roi = [x1, y1, x2, y2]: zona del auto (con margen). Se recorta solo esa zona, así los autos vecinos
    quedan fuera y el modelo trabaja con más resolución. Después se deja solo la pieza conectada más grande."""
    sufijo = '' if not roi else '-roi' + '-'.join(map(str, roi))
    dst = f'{CACHE}/mascaras/{os.path.basename(archivo)}{sufijo}.png'
    if not os.path.exists(dst):
        from rembg import remove, new_session
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        im = ImageOps.exif_transpose(Image.open(archivo)).convert('RGB')
        x1, y1, x2, y2 = roi or (0, 0, im.width, im.height)
        zona = im.crop((x1, y1, x2, y2))
        sm = zona.copy(); sm.thumbnail((1600, 1600))
        mz = remove(sm, session=new_session('birefnet-general'), only_mask=True).resize(zona.size, Image.LANCZOS)
        m = Image.new('L', im.size, 0); m.paste(mz, (x1, y1))
        m.save(dst)
    return solo_auto(Image.open(dst).convert('L'))


def limpiar_pasto(im, m):
    """Saca del recorte el pasto pegado abajo de las ruedas (es fondo, no auto).
    Solo actúa en el 12 % inferior, solo en el borde exterior del recorte (12 px) y solo en verde de pasto:
    así nunca toca pintura, llantas ni plásticos del auto. El auto no se retoca."""
    import numpy as np, cv2
    a = np.array(m); bb = m.getbbox()
    if not bb: return m
    y0 = bb[3] - int((bb[3] - bb[1]) * .12)
    hsv = cv2.cvtColor(np.array(im), cv2.COLOR_RGB2HSV)  # H 0-180
    h, sat, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
    dentro = (a > 20).astype('uint8')
    borde = dentro - cv2.erode(dentro, np.ones((25, 25), 'uint8'))
    pasto = (h >= 33) & (h <= 85) & (sat > 60) & (v > 45) & (borde > 0)
    pasto[:y0] = False
    a[pasto] = 0
    return solo_auto(Image.fromarray(a))


def limpiar_techo(im, m, zonas):
    """Quita lo que asoma sobre el techo (otro auto detrás). zonas = [[x1, x2, y_max], ...]:
    en cada columna de x1 a x2 borra el recorte por encima del primer píxel claro y sin color
    (el techo) que aparece antes de y_max. Solo para fotos marcadas a mano en el JSON."""
    import numpy as np, cv2
    if not zonas: return m
    a = np.array(m); hsv = cv2.cvtColor(np.array(im), cv2.COLOR_RGB2HSV)
    techo = (hsv[..., 1] < 35) & (hsv[..., 2] > 150) & (a > 20)
    for x1, x2, ymax in zonas:
        for x in range(x1, x2):
            ys = np.nonzero(techo[:ymax, x])[0]
            # primer tramo de 6 px seguidos de techo
            for y in ys:
                if techo[y:y + 6, x].all(): a[:y, x] = 0; break
        z = a[:ymax, x1:x2]  # sin puntas sueltas en el borde del techo
        a[:ymax, x1:x2] = cv2.morphologyEx(z, cv2.MORPH_OPEN, np.ones((9, 9), 'uint8'))
    return solo_auto(Image.fromarray(a))


def solo_auto(m):
    """Deja solo la mancha conectada más grande (el auto) y descarta restos sueltos del fondo."""
    import numpy as np, cv2
    a = np.array(m)
    n, lab, st, _ = cv2.connectedComponentsWithStats((a > 40).astype('uint8'), 8)
    if n <= 2: return m
    grande = 1 + int(np.argmax(st[1:, cv2.CC_STAT_AREA]))
    keep = cv2.dilate((lab == grande).astype('uint8'), np.ones((9, 9), 'uint8'))
    return Image.fromarray((a * keep).astype('uint8'))


def f(p, s): return ImageFont.truetype(p, int(s))


def icono(nombre, px, color='#ffffff'):
    m = re.search(r'<symbol id="%s" viewBox="([^"]+)">(.*?)</symbol>' % re.escape(nombre), SVG, re.S)
    svg = (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{m.group(1)}" width="{px}" height="{px}" fill="none" '
           f'stroke="{color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">{m.group(2)}</svg>')
    return Image.open(io.BytesIO(cairosvg.svg2png(bytestring=svg.encode()))).convert('RGBA')


def wa_icono(px):
    m = re.search(r'<symbol id="wa" viewBox="([^"]+)"[^>]*>(.*?)</symbol>', SVG, re.S)
    svg = f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{m.group(1)}" width="{px}" height="{px}" fill="#ffffff">{m.group(2)}</svg>'
    return Image.open(io.BytesIO(cairosvg.svg2png(bytestring=svg.encode()))).convert('RGBA')


def logo_placa(w, radio):
    lw = round(w * .78); lg = LOGO.resize((lw, round(LOGO.height * lw / LOGO.width)), Image.LANCZOS)
    h = lg.height + round(w * .12)
    p = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    ImageDraw.Draw(p).rounded_rectangle([0, 0, w - 1, h - 1], radio, fill=(255, 255, 255, 255))
    p.alpha_composite(lg, ((w - lw) // 2, (h - lg.height) // 2)); return p


def graduar(im):
    im = ImageOps.autocontrast(im, cutoff=0.3)
    im = ImageEnhance.Color(im).enhance(1.06)
    im = ImageEnhance.Contrast(im).enhance(1.05)
    return im.filter(ImageFilter.UnsharpMask(1.6, 45, 3))


def cubrir(im, W, H, fx=.5, fy=.5):
    r = max(W / im.width, H / im.height); im = im.resize((round(im.width * r), round(im.height * r)), Image.LANCZOS)
    x = min(max(round(fx * im.width - W / 2), 0), im.width - W); y = min(max(round(fy * im.height - H / 2), 0), im.height - H)
    return im.crop((x, y, x + W, y + H))


def fondo_estudio(W, H, piso):
    """Estudio gris carbón con luz detrás del auto y piso."""
    g = Image.new('RGB', (W, H), (18, 18, 20))
    luz = Image.new('L', (W, H), 0)
    ImageDraw.Draw(luz).ellipse([W * .05, H * -.15, W * .95, piso * 1.05], fill=255)
    luz = luz.filter(ImageFilter.GaussianBlur(W // 7))
    g = Image.composite(Image.new('RGB', (W, H), (78, 80, 86)), g, luz)
    d = ImageDraw.Draw(g)
    for i in range(H - piso):  # piso un poco más claro que se oscurece hacia abajo
        t = i / max(1, H - piso)
        c = int(58 - 40 * t)
        d.line([(0, piso + i), (W, piso + i)], fill=(c, c, c + 3))
    # línea de horizonte suave
    d.line([(0, piso), (W, piso)], fill=(90, 92, 98), width=1)
    return g.filter(ImageFilter.GaussianBlur(1))


def abrir(cod, tapar):
    im = ImageOps.exif_transpose(Image.open(os.path.join(FOTOS, cod))).convert('RGB')
    for (x1, y1, x2, y2) in tapar:  # adhesivo que puede mostrar patente: pixelado
        z = im.crop((x1, y1, x2, y2))
        z = z.resize((max(1, (x2 - x1) // 14), max(1, (y2 - y1) // 14))).resize(z.size, Image.NEAREST).filter(ImageFilter.GaussianBlur(4))
        im.paste(z, (x1, y1))
    return graduar(im)


def estudio(cod, tapar, roi, techo, W, H, ancho_max, alto_max, piso):
    im = abrir(cod, tapar)
    m = limpiar_techo(im, limpiar_pasto(im, mascara(os.path.join(FOTOS, cod), roi)), techo).point(lambda p: 0 if p < 20 else p)
    car = im.copy(); car.putalpha(m); car = car.crop(m.getbbox())
    r = min(ancho_max / car.width, alto_max / car.height)
    car = car.resize((round(car.width * r), round(car.height * r)), Image.LANCZOS)
    lz = fondo_estudio(W, H, piso - round(car.height * .18)).convert('RGBA')
    x = (W - car.width) // 2; y = piso - car.height
    sh = Image.new('L', (W, H), 0)
    ImageDraw.Draw(sh).ellipse([x + car.width * .04, piso - car.height * .06, x + car.width * .96, piso + car.height * .06], fill=210)
    sh = sh.filter(ImageFilter.GaussianBlur(max(6, car.height // 18)))
    lz.alpha_composite(Image.merge('RGBA', [Image.new('L', (W, H), 0)] * 3 + [sh]))
    ref = ImageOps.flip(car); a = ref.getchannel('A')
    grad = Image.linear_gradient('L').resize(ref.size).point(lambda p: max(0, 70 - p))
    ref.putalpha(ImageChops.multiply(a, grad.point(lambda p: int(p * 255 / 70))).point(lambda p: int(p * .22)))
    lz.alpha_composite(ref, (x, piso - 2))
    lz.alpha_composite(car, (x, y))
    return lz


def emblema(marca, px):
    import io, re, cairosvg
    nombre, color = MARCAS[marca]
    svg = open(f'{CACHE}/si/package/icons/{nombre}.svg').read()
    svg = re.sub(r'<svg ', f'<svg width="{px}" height="{px}" fill="{color}" ', svg, count=1)
    return Image.open(io.BytesIO(cairosvg.svg2png(bytestring=svg.encode()))).convert('RGBA')


def qr_tarjeta(texto, lado, s):
    import qrcode, urllib.parse
    url = 'https://wa.me/56953817335?text=' + urllib.parse.quote(texto)
    q = qrcode.QRCode(border=1, box_size=1, error_correction=qrcode.constants.ERROR_CORRECT_L)
    q.add_data(url); q.make(fit=True)
    mods = q.modules_count + 2
    q.box_size = max(2, lado // mods)
    img = q.make_image(fill_color=(12, 12, 13), back_color='white').convert('RGBA')
    lado = img.width
    alto = lado + round(52 * s)
    t = Image.new('RGBA', (lado + round(24 * s), alto + round(12 * s)), (0, 0, 0, 0))
    dt = ImageDraw.Draw(t)
    dt.rounded_rectangle([0, 0, t.width - 1, t.height - 1], round(12 * s), fill=(255, 255, 255, 255))
    t.alpha_composite(img, (round(12 * s), round(12 * s)))
    dt.text((t.width // 2, lado + round(18 * s)), 'ESCANEE Y COTICE', font=f(F7, 22 * s), fill=(12, 12, 13), anchor='ma')
    dt.text((t.width // 2, lado + round(42 * s)), 'por WhatsApp', font=f(F6, 18 * s), fill=(110, 110, 110), anchor='ma')
    return t


def insignia(d, lz, x, y, s, marca):
    h = round(46 * s); em = emblema(marca, round(30 * s)); fm = f(F7, 26 * s)
    w = round(14 * s) + em.width + round(10 * s) + int(d.textlength(marca, font=fm)) + round(16 * s)
    d.rounded_rectangle([x, y, x + w, y + h], h // 2, fill=(255, 255, 255))
    lz.alpha_composite(em, (x + round(14 * s), y + (h - em.height) // 2))
    d.text((x + round(14 * s) + em.width + round(10 * s), y + h // 2), marca, font=fm, fill=(12, 12, 13), anchor='lm')
    return w, h


def confianza(lz, d, x, y, s, ancho, alto_fila):
    items = [('truck', 'Envíos a todo Chile'), ('card', 'Webpay · Mercado Pago · Transferencia'), ('globe', 'desarmaduriasaravia.cl')]
    fz = f(F6, 24 * s); isz = round(28 * s)
    total = sum(isz + round(8 * s) + d.textlength(t, font=fz) for _, t in items)
    gap = max(round(16 * s), (ancho - total) / (len(items) - 1))
    cx = x
    for ic, t in items:
        lz.alpha_composite(icono(ic, isz, '#d80002'), (int(cx), int(y + (alto_fila - isz) / 2)))
        d.text((cx + isz + round(8 * s), y + alto_fila / 2), t, font=fz, fill=(200, 200, 200), anchor='lm')
        cx += isz + round(8 * s) + d.textlength(t, font=fz) + gap


def ficha(lz, y0, s, a, titulo, sub, fmt, qr_texto):
    W, H = lz.size; vertical = W < H
    d = ImageDraw.Draw(lz)
    capa = Image.new('RGBA', lz.size, (0, 0, 0, 0))
    ImageDraw.Draw(capa).rectangle([0, y0, W, H], fill=(12, 12, 13, 250)); lz.alpha_composite(capa)
    d.rectangle([0, y0, W, y0 + max(3, round(5 * s))], fill=ROJO)
    m = round(54 * s); y = y0 + round(30 * s)
    derecha = W - m
    if fmt == 'web':  # QR a la derecha del panel
        qr = qr_tarjeta(qr_texto, round(176 * s), s)
        lz.alpha_composite(qr, (W - m - qr.width, y0 + round(30 * s)))
        derecha = W - m - qr.width - round(30 * s)
    w, h = insignia(d, lz, m, y, s, a['marca'])
    d.text((m + w + round(16 * s), y + h // 2), sub, font=f(F6, 26 * s), fill=(150, 150, 150), anchor='lm')
    y += h + round(10 * s)
    tam = 88
    while d.textlength(titulo, font=f(F7, tam * s)) > derecha - m and tam > 40: tam -= 4
    d.text((m, y), titulo, font=f(F7, tam * s), fill=BLANCO)
    y += round((tam + 24) * s)
    cols = 5 if not vertical else 3
    cw = (derecha - m) / cols
    for i, (ic, et, val) in enumerate((x['icono'], x['etiqueta'], x['valor']) for x in a['specs']):
        fila, col = divmod(i, cols)
        x = round(m + col * cw); yy = y + fila * round(80 * s)
        if col: d.line([x - round(12 * s), yy + round(4 * s), x - round(12 * s), yy + round(64 * s)], fill=(55, 55, 58), width=2)
        isz = round(38 * s)
        if ic: lz.alpha_composite(icono(ic, isz, '#d80002'), (x, yy + round(14 * s)))
        else: d.ellipse([x + round(5 * s), yy + round(20 * s), x + round(33 * s), yy + round(48 * s)], fill=tuple(a['color']), outline=(200, 200, 200), width=2)
        tx = x + isz + round(10 * s)
        d.text((tx, yy + round(4 * s)), et, font=f(F6, 21 * s), fill=(140, 140, 140))
        d.text((tx, yy + round(27 * s)), val, font=f(F7, 32 * s), fill=BLANCO)
    y += ((len(a['specs']) + cols - 1) // cols) * round(80 * s) + round(14 * s)
    bh = round(66 * s); wi = wa_icono(round(36 * s)); fw = f(F7, 42 * s)
    if not vertical:
        bw = round(400 * s)
        d.rounded_rectangle([m, y, m + bw, y + bh], bh // 2, fill=ROJO)
        lz.alpha_composite(wi, (m + round(24 * s), y + (bh - wi.height) // 2))
        d.text((m + round(72 * s), y + bh // 2), '+56 9 5381 7335', font=fw, fill=BLANCO, anchor='lm')
        confianza(lz, d, m + bw + round(34 * s), y, s, W - m - (m + bw + round(34 * s)), bh)
        y += bh + round(14 * s)
        d.text((m, y), 'Av. Lo Blanco 1072, La Pintana · Retiro en el local · Lun–Vie 10:00–18:00 · Sáb 10:00–15:30', font=f(F6, 21 * s), fill=(120, 120, 120))
        return
    d.rounded_rectangle([m, y, W - m, y + bh], bh // 2, fill=ROJO)
    tw = d.textlength('+56 9 5381 7335', font=fw); x0 = int((W - tw - round(50 * s)) // 2)
    lz.alpha_composite(wi, (x0, y + (bh - wi.height) // 2)); d.text((x0 + round(50 * s), y + bh // 2), '+56 9 5381 7335', font=fw, fill=BLANCO, anchor='lm')
    y += bh + round(20 * s)
    fz = f(F6, 23 * s); isz = round(26 * s)
    for ic, t in [('truck', 'Envíos a todo Chile'), ('card', 'Webpay · Mercado Pago · Transferencia')]:
        tw = isz + round(8 * s) + d.textlength(t, font=fz); x0 = int((W - tw) // 2)
        lz.alpha_composite(icono(ic, isz, '#d80002'), (x0, y)); d.text((x0 + isz + round(8 * s), y + isz // 2), t, font=fz, fill=(200, 200, 200), anchor='lm')
        y += round(36 * s)
    y += round(8 * s)
    if fmt == 'fb':
        qr = qr_tarjeta(qr_texto, round(190 * s), s)
        bloque = qr.width + round(30 * s) + int(d.textlength('Envíenos su patente o el N° de pieza', font=f(F7, 36 * s)))
        x0 = (W - bloque) // 2
        lz.alpha_composite(qr, (x0, y)); tx = x0 + qr.width + round(30 * s); ty = y + round(30 * s)
        d.text((tx, ty), 'Envíenos su patente o el N° de pieza', font=f(F7, 36 * s), fill=BLANCO); ty += round(48 * s)
        d.text((tx, ty), 'y le cotizamos al tiro.', font=f(F6, 30 * s), fill=(190, 190, 190)); ty += round(56 * s)
        d.text((tx, ty), 'Lun–Vie 10:00–18:00', font=f(F6, 26 * s), fill=(150, 150, 150)); ty += round(34 * s)
        d.text((tx, ty), 'Sáb 10:00–15:30', font=f(F6, 26 * s), fill=(150, 150, 150))
        y += qr.height + round(26 * s)
    d.text((W // 2, y), 'desarmaduriasaravia.cl  ·  Av. Lo Blanco 1072, La Pintana', font=f(F6, 24 * s), fill=(150, 150, 150), anchor='ma')


def cabecera(lz, s, nota):
    W = lz.size[0]; m = round(54 * s)
    lz.alpha_composite(logo_placa(round(250 * s), round(10 * s)), (m, round(40 * s)))
    if nota: ImageDraw.Draw(lz).text((W - m, round(48 * s)), nota, font=f(F6, 22 * s), fill=(170, 170, 170), anchor='ra')


# panel (alto), escala ficha, escala cabecera por formato
LAYOUT = {'web': (420, 1.0, 1.0), 'ig': (580, .95, .85), 'fb': (1060, 1.12, 1.1)}


def pieza(a, foto, fmt):
    cod, nom, tit, fx, fy, tapar = foto['archivo'], foto['nombre'], foto['pieza'], foto['fx'], foto['fy'], foto['tapar']
    W, H = FMT[fmt]; panel, s, sc = LAYOUT[fmt]
    top = H - panel
    if tit is None:
        if fmt == 'web': lz = estudio(cod, tapar, foto.get('roi'), foto.get('techo'), W, top, 1200, 450, top - 40)
        elif fmt == 'ig': lz = estudio(cod, tapar, foto.get('roi'), foto.get('techo'), W, top, 960, 520, top - 60)
        else: lz = estudio(cod, tapar, foto.get('roi'), foto.get('techo'), W, top, 1100, 900, int(top * .70))
        full = Image.new('RGBA', (W, H)); full.paste(lz, (0, 0))
        cabecera(full, sc, NOTA if fmt == 'web' else 'Foto real · fondo editado')
        ficha(full, top, s, a, a['modelo'], 'VEHÍCULO EN DESARME · LA PINTANA', fmt, f"Hola, me interesan repuestos del {a['nombre']}")
    else:
        im = abrir(cod, tapar)
        full = Image.new('RGBA', (W, H)); full.paste(cubrir(im, W, top + 10, fx, fy), (0, 0))
        cabecera(full, sc, None)
        ficha(full, top, s, a, tit, a['linea'].replace(a['marca'] + ' ', '') + ' · EN DESARME', fmt, f"Hola, me interesa {tit} del {a['corto']}")
    return full.convert('RGB')


def verificar_qr(rutas):
    try:
        import zxingcpp
    except ImportError:
        print('aviso: instale zxing-cpp para verificar los QR'); return
    malos = [p for p in rutas if not any(r.text.startswith('https://wa.me/56953817335') for r in zxingcpp.read_barcodes(Image.open(p)))]
    print('QR verificados:', len(rutas) - len(malos), 'de', len(rutas), *(['FALLAN:'] + malos if malos else []))


def main():
    global FOTOS
    ap = argparse.ArgumentParser(); ap.add_argument('config'); ap.add_argument('--fotos', required=True)
    ap.add_argument('--salida', default=os.path.join(CACHE, 'salida')); ap.add_argument('--repo', action='store_true')
    o = ap.parse_args(); FOTOS = o.fotos
    cfg = o.config if os.path.exists(o.config) else os.path.join(os.path.dirname(__file__), o.config)
    a = json.load(open(cfg)); out = os.path.join(o.salida, a['clave']); hechas = []
    for fmt in FMT: os.makedirs(f'{out}/{fmt}', exist_ok=True)
    for foto in a['fotos']:
        for fmt in foto['formatos'].split():
            p = f"{out}/{fmt}/{a['slug']}-{foto['nombre']}.jpg"
            pieza(a, foto, fmt).save(p, quality=90, optimize=True, progressive=True); hechas.append(p); print(fmt, foto['nombre'], flush=True)
    verificar_qr([p for p in hechas if '/ig/' not in p])
    if o.repo:
        dst = f"{REPO}/img/repuestos/{a['carpeta']}"; os.makedirs(dst, exist_ok=True)
        for p in sorted(glob.glob(f'{out}/web/*.jpg')):
            base = os.path.basename(p)[:-4]; im = Image.open(p)
            im.save(f'{dst}/{base}.jpg', quality=88, optimize=True, progressive=True)
            im.resize((1000, 667), Image.LANCZOS).save(f'{dst}/{base}-m.webp', quality=84)
            im.resize((480, 320), Image.LANCZOS).save(f'{dst}/{base}-t.webp', quality=80)
        print('Galería web copiada a', dst)
        # Sección "Fotos reales sin editar": las tomas del auto completo tal cual, solo con la patente/papeles
        # pixelados, sin color ni recorte, y sin metadatos (EXIF con GPS) al guardar.
        os.makedirs(f'{dst}/real', exist_ok=True); n = 0
        for foto in a['fotos']:
            if foto['pieza'] is not None: continue
            n += 1; im = ImageOps.exif_transpose(Image.open(os.path.join(FOTOS, foto['archivo']))).convert('RGB')
            for (x1, y1, x2, y2) in foto['tapar']:
                z = im.crop((x1, y1, x2, y2))
                z = z.resize((max(1, (x2 - x1) // 14), max(1, (y2 - y1) // 14))).resize(z.size, Image.NEAREST).filter(ImageFilter.GaussianBlur(4))
                im.paste(z, (x1, y1))
            im.thumbnail((1400, 1400), Image.LANCZOS); base = f"{dst}/real/{a['slug']}-real-{n:02d}"
            im.save(base + '.jpg', quality=85, optimize=True, progressive=True)
            t = im.copy(); t.thumbnail((480, 480)); t.save(base + '-t.webp', quality=80)
        print('Fotos reales sin editar:', n)


if __name__ == '__main__':
    main()
