"""Recorta os heróis derrotados (caídos no chão) de design/herois-derrotados.webp.

Uso: python design/recortar_derrotados.py [pasta-de-previa]
Gera img/herois/<heroi>-caido.webp (fundo transparente, até 480px de largura).

O fundo é chão de terra com pedras e grama. Fundo = pixels que não são o
contorno escuro e que estão ligados à borda; o contorno grosso do desenho
segura o preenchimento. Pedras e tufos de grama soltos sobram como ilhas:
ficam só as partes grandes (o herói e as armas caídas ao lado dele).
"""
import sys
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / 'design' / 'herois-derrotados.webp'
MAX_W = 480

# Caixa (x0, y0, x1, y1) na imagem de 1376x768 e áreas a apagar (título e
# nomes escritos que encostam no desenho), também em coordenadas da imagem.
HEROES = {
    'guerreiro': {'box': (40, 60, 640, 395), 'erase': [(320, 0, 1376, 100), (240, 378, 460, 768)]},
    'maga': {'box': (690, 100, 1320, 398), 'erase': [(960, 376, 1110, 768)]},
    'arqueira': {'box': (55, 405, 720, 740), 'erase': [(230, 380, 450, 422), (230, 712, 440, 768)], 'holes': True},
    'ladino': {'box': (780, 405, 1345, 716), 'erase': [(960, 380, 1100, 428)]},
}
# Ilhas menores que isso (fração da área do recorte) são pedras e grama.
MIN_PART = 0.012


def flood(open_, seeds):
    h, w = open_.shape
    seen = np.zeros_like(open_)
    q = deque()
    for y, x in seeds:
        if open_[y, x] and not seen[y, x]:
            seen[y, x] = True
            q.append((y, x))
    while q:
        y, x = q.popleft()
        for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            ny, nx = y + dy, x + dx
            if 0 <= ny < h and 0 <= nx < w and open_[ny, nx] and not seen[ny, nx]:
                seen[ny, nx] = True
                q.append((ny, nx))
    return seen


def parts(mask):
    """Partes ligadas (4 vizinhos) de uma máscara: lista de máscaras."""
    left = mask.copy()
    out = []
    for y, x in zip(*np.nonzero(mask)):
        if left[y, x]:
            comp = flood(left, [(y, x)])
            left &= ~comp
            out.append(comp)
    return out


SAND = np.array([222, 183, 118])


def sand_holes(rgb, lum, bg):
    """Terra presa dentro do desenho (entre o arco e a corda): manchas cor de
    chão que não encostam na borda."""
    sandy = (np.abs(rgb - SAND) < [34, 32, 36]).all(axis=2) & (lum > 92) & ~bg
    holes = np.zeros_like(bg)
    for comp in parts(sandy):
        if comp.sum() >= 60:
            holes |= comp
    return holes


def cut(a, erase, box, holes=False):
    rgb = a[:, :, :3].astype(int)
    lum = rgb.mean(axis=2)
    h, w = lum.shape
    gone = np.zeros((h, w), bool)
    x0, y0 = box[0], box[1]
    for ex0, ey0, ex1, ey1 in erase:
        gone[max(0, ey0 - y0):max(0, ey1 - y0), max(0, ex0 - x0):max(0, ex1 - x0)] = True
    # Tudo que não é contorno escuro pode ser fundo, se ligado à borda.
    open_ = (lum > 92) | gone
    edge = [(y, x) for x in range(w) for y in (0, h - 1)] + [(y, x) for y in range(h) for x in (0, w - 1)]
    bg = flood(open_, edge) | gone
    if holes:
        bg |= sand_holes(rgb, lum, bg)
    fg = ~bg
    keep = np.zeros_like(fg)
    for comp in parts(fg):
        if comp.sum() >= MIN_PART * h * w:
            keep |= comp
    # O contorno de fora vem junto com uma franja de terra: tira 1px.
    keep = np.array(Image.fromarray(keep.astype(np.uint8) * 255).filter(ImageFilter.MinFilter(3))) > 0
    return keep


def main():
    preview = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    im = Image.open(SRC).convert('RGB')
    for name, cfg in HEROES.items():
        box = cfg['box']
        a = np.array(im.crop(box).convert('RGBA'))
        keep = cut(a, cfg['erase'], box, cfg.get('holes', False))
        alpha = np.where(keep, 255, 0).astype(np.uint8)
        soft = np.array(Image.fromarray(alpha).filter(ImageFilter.GaussianBlur(0.8)))
        alpha = np.minimum(alpha, soft)
        alpha[alpha < 40] = 0
        a[:, :, 3] = alpha
        out = Image.fromarray(a)
        out = out.crop(out.getbbox())
        if out.width > MAX_W:
            out = out.resize((MAX_W, round(out.height * MAX_W / out.width)), Image.LANCZOS)
        path = ROOT / 'img' / 'herois' / f'{name}-caido.webp'
        out.save(path, 'WEBP', quality=86, method=6)
        print(name, out.size, path.stat().st_size // 1024, 'KB')
        if preview:
            # Prévia sobre fundo xadrez, para ver o que sobrou do chão.
            bgp = Image.new('RGBA', out.size, (40, 44, 60, 255))
            bgp.alpha_composite(out)
            bgp.save(preview / f'prev_{name}.png')


if __name__ == '__main__':
    main()
