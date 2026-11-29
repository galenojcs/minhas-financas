"""Recorta os personagens de design/personagens.jpg e tira o fundo.

Uso: python design/recortar.py
Gera img/herois/*.webp e img/chefoes/*.webp (fundo transparente, 320px de altura no máximo).
"""
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'design' / 'personagens.jpg'

# Caixas aproximadas (x0, y0, x1, y1) na imagem de 2000x1342, sem os nomes.
BOXES = {
    'herois/guerreiro': (20, 120, 430, 662),
    'herois/maga': (490, 120, 935, 665),
    'herois/arqueira': (100, 735, 470, 1255),
    'herois/ladino': (580, 735, 925, 1255),
    'chefoes/slime': (1030, 135, 1330, 448),
    'chefoes/goblin': (1345, 140, 1625, 452),
    'chefoes/polvo': (1640, 120, 1980, 452),
    'chefoes/golem': (1085, 525, 1370, 842),
    'chefoes/fantasma': (1660, 520, 1950, 840),
    'chefoes/dragao': (1075, 930, 1395, 1240),
    'chefoes/caveira': (1425, 930, 1700, 1225),
    'chefoes/hidra': (1690, 930, 1995, 1245),
}
MAX_H = 320


# Ajustes por personagem:
#   pastel: também tira o brilho claro e colorido em volta (fogo da caveira)
#   holes: tira o fundo preso dentro do desenho (entre pernas, arco e corda)
OPTS = {
    'chefoes/caveira': {'pastel': True},
    'chefoes/fantasma': {'holes': False},
}


def flood(open_, seeds):
    h, w = open_.shape
    seen = np.zeros_like(open_)
    q = deque()
    for y, x in seeds:
        if open_[y, x] and not seen[y, x]:
            seen[y, x] = True; q.append((y, x))
    comp = []
    while q:
        y, x = q.popleft()
        comp.append((y, x))
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and open_[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True; q.append((ny, nx))
    return seen, comp


def background_mask(a, opts):
    """Fundo = pixels claros e sem cor ligados à borda (para na linha escura do contorno)."""
    rgb = a[:, :, :3].astype(int)
    lum = rgb.mean(axis=2)
    sat = rgb.max(axis=2) - rgb.min(axis=2)
    h, w = lum.shape
    open_ = (lum > 168) & (sat < 22)
    if opts.get('pastel'):
        open_ |= (lum > 225) & (sat < 70)
    # Sombra no chão: mais escura, só na faixa de baixo.
    floor = np.zeros_like(open_)
    floor[int(h * 0.86):] = True
    open_ |= floor & (lum > 140) & (sat < 26)
    edge = [(y, x) for x in range(w) for y in (0, h - 1)] + [(y, x) for y in range(h) for x in (0, w - 1)]
    bg, _ = flood(open_, edge)
    if opts.get('holes', True):
        # Buracos: manchas grandes quase brancas, presas dentro do desenho.
        hole = (lum > 234) & (sat < 10) & ~bg
        left = hole.copy()
        for y, x in zip(*np.nonzero(hole)):
            if not left[y, x]:
                continue
            seen, comp = flood(left, [(y, x)])
            left &= ~seen
            if len(comp) >= 80:
                bg |= seen
    return bg


def main():
    im = Image.open(SRC).convert('RGB')
    for name, box in BOXES.items():
        crop = im.crop(box)
        a = np.array(crop.convert('RGBA'))
        bg = background_mask(a, OPTS.get(name, {}))
        alpha = np.where(bg, 0, 255).astype(np.uint8)
        # Bordas suaves: desfoca só o alfa e mantém o miolo opaco.
        soft = np.array(Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(0.8)))
        alpha = np.minimum(alpha, soft)
        alpha[alpha < 40] = 0
        a[:, :, 3] = alpha
        out = Image.fromarray(a)
        bbox = out.getbbox()
        out = out.crop(bbox)
        if out.height > MAX_H:
            out = out.resize((round(out.width * MAX_H / out.height), MAX_H), Image.LANCZOS)
        path = ROOT / 'img' / f'{name}.webp'
        path.parent.mkdir(parents=True, exist_ok=True)
        out.save(path, 'WEBP', quality=86, method=6)
        print(name, out.size, path.stat().st_size // 1024, 'KB')


if __name__ == '__main__':
    main()
