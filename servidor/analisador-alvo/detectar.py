#!/usr/bin/env python3
"""
Protótipo de DETECÇÃO DE FUROS em alvos de tiro (parte universal, CV puro).

Objetivo: achar onde os projéteis bateram, independente do MODELO do alvo
(circular, retangular, silhueta) e da COR (preto, branco, zebrado, colorido).
Pontuação NÃO é feita aqui — isso virá do catálogo de modelos. Aqui só
localizamos furos candidatos e marcamos clusters suspeitos (tiros sobrepostos)
pra a IA desagrupar depois.

Ideia central (invariante à cor do fundo): um furo é um blob PEQUENO de alto
contraste local — escuro sobre claro OU claro sobre escuro. tophat realça
pequenas estruturas claras; blackhat realça pequenas estruturas escuras. A soma
dos dois acende o furo nas duas polaridades, sem depender da cor do alvo.

Uso:
    python detectar.py <imagem> [--out anotada.png] [--json saida.json] [--debug]
"""
from __future__ import annotations

import argparse
import json
import sys

import cv2
import numpy as np

# Largura de trabalho: normaliza a escala pra os parâmetros valerem p/ qualquer foto.
LARGURA_TRABALHO = 1400


def carregar_normalizado(caminho: str) -> tuple[np.ndarray, float]:
    """Lê a imagem, corrige orientação e reescala p/ LARGURA_TRABALHO.
    Devolve (bgr, escala) onde escala = largura_original / largura_trabalho."""
    img = cv2.imread(caminho, cv2.IMREAD_COLOR)
    if img is None:
        raise SystemExit(f"não consegui abrir: {caminho}")
    h, w = img.shape[:2]
    escala = w / LARGURA_TRABALHO
    nova = (LARGURA_TRABALHO, round(h / escala))
    return cv2.resize(img, nova, interpolation=cv2.INTER_AREA), escala


def mapa_de_furos(bgr: np.ndarray, raio_px: int) -> np.ndarray:
    """Resposta 'furo-ness' invariante à polaridade (tophat + blackhat)."""
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    # Equaliza iluminação local (sombra, foto torta) sem estourar contraste.
    gray = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8)).apply(gray)

    k = 2 * raio_px + 1
    kernel = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    tophat = cv2.morphologyEx(gray, cv2.MORPH_TOPHAT, kernel)      # claro-sobre-escuro
    blackhat = cv2.morphologyEx(gray, cv2.MORPH_BLACKHAT, kernel)  # escuro-sobre-claro
    resp = cv2.add(tophat, blackhat)
    return cv2.normalize(resp, None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)


def detectar_furos(bgr: np.ndarray, raio_px: int) -> list[dict]:
    """Candidatos a furo. Cada um: x,y (centro), r, area, circularidade, cluster."""
    resp = mapa_de_furos(bgr, raio_px)
    resp = cv2.GaussianBlur(resp, (3, 3), 0)
    _, mask = cv2.threshold(resp, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    mask = cv2.morphologyEx(mask, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))

    area_ideal = np.pi * raio_px * raio_px
    area_min = area_ideal * 0.25
    area_max = area_ideal * 6.0  # acima disso vira "cluster" (vários tiros juntos)

    contornos, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    furos: list[dict] = []
    for c in contornos:
        area = cv2.contourArea(c)
        if area < area_min:
            continue
        per = cv2.arcLength(c, True)
        circ = 4 * np.pi * area / (per * per) if per > 0 else 0
        (x, y), r = cv2.minEnclosingCircle(c)
        # Descarta riscos/linhas (anéis do alvo) por baixa circularidade quando pequeno.
        if circ < 0.35 and area < area_max:
            continue
        cluster = area > area_max or circ < 0.55
        furos.append(
            {
                "x": round(float(x), 1),
                "y": round(float(y), 1),
                "r": round(float(r), 1),
                "area": round(float(area), 1),
                "circularidade": round(float(circ), 2),
                "cluster": bool(cluster),
            }
        )
    return furos


def anotar(bgr: np.ndarray, furos: list[dict]) -> np.ndarray:
    out = bgr.copy()
    for i, f in enumerate(furos, 1):
        cor = (0, 140, 255) if f["cluster"] else (0, 220, 0)  # laranja=cluster, verde=furo
        centro = (int(f["x"]), int(f["y"]))
        cv2.circle(out, centro, max(6, int(f["r"])), cor, 2)
        cv2.putText(out, str(i), (centro[0] + 8, centro[1] - 8),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.6, cor, 2)
    return out


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("imagem")
    ap.add_argument("--out", help="PNG anotado")
    ap.add_argument("--json", help="saída JSON")
    ap.add_argument("--raio", type=int, default=9, help="raio esperado do furo em px (escala de trabalho)")
    args = ap.parse_args()

    bgr, escala = carregar_normalizado(args.imagem)
    furos = detectar_furos(bgr, args.raio)
    clusters = sum(1 for f in furos if f["cluster"])

    resultado = {
        "arquivo": args.imagem,
        "quantidade_candidatos": len(furos),
        "clusters_suspeitos": clusters,
        "furos": furos,
    }
    print(json.dumps({k: resultado[k] for k in ("arquivo", "quantidade_candidatos", "clusters_suspeitos")}, ensure_ascii=False))

    if args.out:
        cv2.imwrite(args.out, anotar(bgr, furos))
    if args.json:
        with open(args.json, "w", encoding="utf-8") as fp:
            json.dump(resultado, fp, ensure_ascii=False, indent=2)


if __name__ == "__main__":
    main()
