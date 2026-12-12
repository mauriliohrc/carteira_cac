"""
Pontuação por GEOMETRIA — o coração determinístico do analisador.

Dado o modelo de alvo (zonas desenhadas no backoffice, coords normalizadas 0..1)
e a posição de cada furo, decide a pontuação SEM IA: ponto-dentro-de-zona +
a regra de linha do modelo. É o que impede "ponto inventado": só pontua o que
cai de fato dentro de uma zona definida.

Trabalhamos em PIXELS da imagem de referência (W,H) — assim o círculo (raio
normalizado pela largura) fica isotrópico e os testes são exatos. O furo também
tem raio (em px), e amostramos seu disco para aplicar a regra de linha quando ele
encosta na divisa entre duas zonas.
"""
from __future__ import annotations

import math
from typing import Literal, Optional, TypedDict

RegraLinha = Literal["MAIOR", "MENOR", "INTERNA", "EXTERNA"]


class Zona(TypedDict):
    id: str
    tipo: str      # PONTUACAO | PUNICAO
    valor: int
    forma: str     # CIRCULO | ELIPSE | RETANGULO | POLIGONO
    geom: dict
    ordem: int     # z-order: maior = mais interna (vence quando sobrepõe)


def _dentro(zona: Zona, W: float, H: float, px: float, py: float) -> bool:
    """O ponto (px,py) em pixels está dentro da zona?"""
    g = zona["geom"]
    if "r" in g:  # círculo (raio normalizado pela largura)
        cx, cy, r = g["cx"] * W, g["cy"] * H, g["r"] * W
        return math.hypot(px - cx, py - cy) <= r
    if "rx" in g:  # elipse
        cx, cy, rx, ry = g["cx"] * W, g["cy"] * H, g["rx"] * W, g["ry"] * H
        if rx <= 0 or ry <= 0:
            return False
        return ((px - cx) / rx) ** 2 + ((py - cy) / ry) ** 2 <= 1.0
    if "pontos" in g:  # polígono (ray casting)
        pts = [(p["x"] * W, p["y"] * H) for p in g["pontos"]]
        return _em_poligono(px, py, pts)
    # retângulo
    x, y, w, h = g["x"] * W, g["y"] * H, g["w"] * W, g["h"] * H
    return x <= px <= x + w and y <= py <= y + h


def _em_poligono(px: float, py: float, pts: list[tuple[float, float]]) -> bool:
    dentro = False
    n = len(pts)
    j = n - 1
    for i in range(n):
        xi, yi = pts[i]
        xj, yj = pts[j]
        if ((yi > py) != (yj > py)) and (px < (xj - xi) * (py - yi) / (yj - yi + 1e-12) + xi):
            dentro = not dentro
        j = i
    return dentro


def _area(zona: Zona, W: float, H: float) -> float:
    """Área da zona em px² (para decidir qual vence numa sobreposição)."""
    g = zona["geom"]
    if "r" in g:
        return math.pi * (g["r"] * W) ** 2
    if "rx" in g:
        return math.pi * (g["rx"] * W) * (g["ry"] * H)
    if "pontos" in g:
        pts = [(p["x"] * W, p["y"] * H) for p in g["pontos"]]
        a = 0.0
        n = len(pts)
        for i in range(n):
            x1, y1 = pts[i]
            x2, y2 = pts[(i + 1) % n]
            a += x1 * y2 - x2 * y1
        return abs(a) / 2
    return (g["w"] * W) * (g["h"] * H)


def _prioridade(z: Zona) -> tuple:
    """Critério de desempate entre zonas sobrepostas: vence a de MAIOR magnitude
    de valor (maior pontuação ou maior punição); empate -> punição ganha; depois
    a de menor área. Independe da ordem de desenho e do tamanho."""
    return (abs(int(z["valor"])), 1 if z["tipo"] == "PUNICAO" else 0)


def zona_do_ponto(zonas: list[Zona], W: float, H: float, px: float, py: float) -> Optional[Zona]:
    """Zona que VENCE no ponto: a de maior magnitude de valor entre as que o
    contêm (maior pontuação ou maior punição). Não depende de ordem nem de área."""
    candidatas = [z for z in zonas if _dentro(z, W, H, px, py)]
    if not candidatas:
        return None
    # desempate final por menor área (ex.: dois valores iguais sobrepostos)
    return max(candidatas, key=lambda z: (*_prioridade(z), -_area(z, W, H)))


class ResultadoFuro(TypedDict):
    x: float            # normalizado 0..1 (por largura)
    y: float            # normalizado 0..1 (por altura)
    valor: int
    regiao: str         # rótulo (valor da zona, "punição" ou "fora")
    tipo: str           # PONTUACAO | PUNICAO | FORA
    na_linha: bool      # true quando o disco do furo cruza uma divisa


# Direções amostradas na borda do disco do furo (8 pontos) p/ detectar divisa.
_ANG = [i * math.pi / 4 for i in range(8)]


def pontuar_furo(
    zonas: list[Zona],
    regra: RegraLinha,
    W: float,
    H: float,
    fx: float,
    fy: float,
    fr: float,
) -> ResultadoFuro:
    """Pontua um furo. (fx,fy) centro e fr RAIO, todos normalizados pela largura
    para x/raio e pela altura para y; fr é tratado como raio em px = fr*W."""
    cx, cy, r_px = fx * W, fy * H, max(fr * W, 1.0)

    # Avalia o VALOR efetivo no centro e em 8 pontos da borda do disco.
    # Guarda (valor, area, tipo): area menor = zona mais interna; FORA = inf.
    amostras: list[tuple[int, float, str]] = []
    pontos = [(cx, cy)] + [(cx + r_px * math.cos(a), cy + r_px * math.sin(a)) for a in _ANG]
    for px, py in pontos:
        z = zona_do_ponto(zonas, W, H, px, py)
        if z is None:
            amostras.append((0, float("inf"), "FORA"))
        else:
            amostras.append((int(z["valor"]), _area(z, W, H), z["tipo"]))

    valores = {a[0] for a in amostras}
    na_linha = len(valores) > 1

    if not na_linha:
        v, _area_sel, tipo = amostras[0]
    else:
        # Disco cruza divisa -> aplica a regra de linha do modelo.
        if regra == "MAIOR":
            escolha = max(amostras, key=lambda a: a[0])
        elif regra == "MENOR":
            escolha = min(amostras, key=lambda a: a[0])
        elif regra == "INTERNA":
            escolha = min(amostras, key=lambda a: a[1])  # menor área = mais interna
        else:  # EXTERNA
            escolha = max(amostras, key=lambda a: a[1])  # maior área = mais externa
        v, _area_sel, tipo = escolha

    regiao = "fora" if tipo == "FORA" else (f"punição {v}" if tipo == "PUNICAO" else str(v))
    return {"x": fx, "y": fy, "valor": v, "regiao": regiao, "tipo": tipo, "na_linha": na_linha}


class Pontuacao(TypedDict):
    disparos: list[ResultadoFuro]
    quantidade: int
    pontuacaoTotal: int


def pontuar(
    zonas: list[Zona],
    regra: RegraLinha,
    W: float,
    H: float,
    furos: list[dict],
) -> Pontuacao:
    """Pontua uma lista de furos (cada um {x,y,r} normalizados)."""
    zord = sorted(zonas, key=lambda z: z["ordem"])
    disparos = [
        pontuar_furo(zord, regra, W, H, f["x"], f["y"], f.get("r", 0.01)) for f in furos
    ]
    total = sum(d["valor"] for d in disparos)
    return {"disparos": disparos, "quantidade": len(disparos), "pontuacaoTotal": total}
