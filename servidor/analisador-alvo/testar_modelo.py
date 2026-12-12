#!/usr/bin/env python3
"""
Teste ponta-a-ponta (manual) do analisador contra UM modelo real:

  foto do atirador + modelo (zonas/borda em coords da referência)
    -> alinha a foto à referência por homografia (ORB)
    -> detecta furos (tophat+blackhat) DENTRO do alvo
    -> mapeia cada furo pro espaço do modelo e pontua (geometria.py)
    -> salva imagem anotada + imprime a pontuação

Uso:
  python testar_modelo.py <foto> <ref> <modelo.json> --out <anotada.png>
"""
from __future__ import annotations

import argparse
import json

import cv2
import numpy as np

from analisador.geometria import pontuar

LARG = 1500  # largura de trabalho da foto


def reescala(img, larg):
    h, w = img.shape[:2]
    return cv2.resize(img, (larg, round(h / (w / larg))), interpolation=cv2.INTER_AREA)


def homografia(ref_gray, shot_gray):
    """H que leva pontos da REFERÊNCIA -> FOTO (e a inversa)."""
    orb = cv2.ORB_create(6000)
    k1, d1 = orb.detectAndCompute(ref_gray, None)
    k2, d2 = orb.detectAndCompute(shot_gray, None)
    bf = cv2.BFMatcher(cv2.NORM_HAMMING)
    matches = bf.knnMatch(d1, d2, k=2)
    bons = [m for m, n in matches if m.distance < 0.75 * n.distance]
    if len(bons) < 12:
        raise SystemExit(f"poucos matches ({len(bons)}) — alinhamento falhou")
    src = np.float32([k1[m.queryIdx].pt for m in bons]).reshape(-1, 1, 2)
    dst = np.float32([k2[m.trainIdx].pt for m in bons]).reshape(-1, 1, 2)
    H_ref2shot, inl = cv2.findHomography(src, dst, cv2.RANSAC, 5.0)
    if H_ref2shot is None:
        raise SystemExit("findHomography falhou")
    print(f"alinhamento: {int(inl.sum())}/{len(bons)} matches inliers")
    return H_ref2shot, np.linalg.inv(H_ref2shot)


def warp_pts(pts, H):
    p = np.float32(pts).reshape(-1, 1, 2)
    return cv2.perspectiveTransform(p, H).reshape(-1, 2)


def detectar_furos(shot_bgr, ref_warp_bgr, mask, raio=9):
    """Híbrido: DETECTA direto (tophat+blackhat, invariante à cor do fundo) e
    REJEITA o que também existe na referência alinhada (número/logo/linha =
    diferença baixa). O furo é novo -> diferença alta -> fica. Assim não perde
    furo colado numa linha impressa, mas elimina os falso-positivos do desenho."""
    g_shot = cv2.createCLAHE(2.0, (8, 8)).apply(cv2.cvtColor(shot_bgr, cv2.COLOR_BGR2GRAY))
    g_ref = cv2.createCLAHE(2.0, (8, 8)).apply(cv2.cvtColor(ref_warp_bgr, cv2.COLOR_BGR2GRAY))
    diff = cv2.absdiff(g_shot, g_ref)

    k = 2 * raio + 1
    ker = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (k, k))
    resp = cv2.add(cv2.morphologyEx(g_shot, cv2.MORPH_TOPHAT, ker),
                   cv2.morphologyEx(g_shot, cv2.MORPH_BLACKHAT, ker))
    resp = cv2.normalize(resp, None, 0, 255, cv2.NORM_MINMAX).astype(np.uint8)
    resp = cv2.GaussianBlur(resp, (3, 3), 0)
    # Otsu na resposta inteira (evita colapso do limiar), depois restringe à máscara.
    _, bw = cv2.threshold(resp, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    bw = cv2.bitwise_and(bw, mask)
    bw = cv2.morphologyEx(bw, cv2.MORPH_OPEN, np.ones((3, 3), np.uint8))
    bw = cv2.morphologyEx(bw, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))

    area_id = np.pi * raio * raio
    cont, _ = cv2.findContours(bw, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    furos = []
    for c in cont:
        a = cv2.contourArea(c)
        if a < area_id * 0.35 or a > area_id * 14:
            continue
        per = cv2.arcLength(c, True)
        circ = 4 * np.pi * a / (per * per) if per else 0
        if circ < 0.45:
            continue
        (x, y), r = cv2.minEnclosingCircle(c)
        # REJEIÇÃO por diferença: o furo tem de ser NOVO vs. a referência.
        disco = np.zeros(diff.shape, np.uint8)
        cv2.circle(disco, (int(x), int(y)), max(3, int(r)), 255, -1)
        disco = cv2.bitwise_and(disco, mask)
        if cv2.countNonZero(disco) == 0:
            continue
        media_diff = cv2.mean(diff, mask=disco)[0]
        if media_diff < 30:  # existe igual na referência -> desenho impresso
            continue
        furos.append((float(x), float(y), float(r), a > area_id * 5 or circ < 0.6))
    return furos


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("foto")
    ap.add_argument("ref")
    ap.add_argument("modelo")
    ap.add_argument("--out", required=True)
    ap.add_argument("--raio", type=int, default=9)
    args = ap.parse_args()

    with open(args.modelo, encoding="utf-8") as f:
        modelo = json.load(f)
    zonas = modelo["zonas"] if isinstance(modelo["zonas"], list) else json.loads(modelo["zonas"])
    borda = modelo.get("bordaPontos")
    if isinstance(borda, str):
        borda = json.loads(borda)
    regra = modelo.get("regraLinha", "MAIOR")

    ref = cv2.imread(args.ref)
    shot = reescala(cv2.imread(args.foto), LARG)
    refH, refW = ref.shape[:2]

    H_r2s, H_s2r = homografia(cv2.cvtColor(ref, cv2.COLOR_BGR2GRAY),
                              cv2.cvtColor(shot, cv2.COLOR_BGR2GRAY))

    # Máscara de DETECÇÃO = área das ZONAS (o que pontua). Tudo fora disso não
    # vira ponto, então restringir aqui mata FPs de fundo/prendedor/mancha
    # externa, independentemente de quão "larga" a borda foi marcada.
    mask = np.zeros(shot.shape[:2], np.uint8)
    for z in zonas:
        g = z["geom"]
        if "w" in g:
            cantos = [(g["x"], g["y"]), (g["x"] + g["w"], g["y"]),
                      (g["x"] + g["w"], g["y"] + g["h"]), (g["x"], g["y"] + g["h"])]
        elif "pontos" in g:
            cantos = [(p["x"], p["y"]) for p in g["pontos"]]
        else:
            continue
        pg = warp_pts([(cx * refW, cy * refH) for cx, cy in cantos], H_r2s)
        cv2.fillPoly(mask, [pg.astype(np.int32)], 255)
    if cv2.countNonZero(mask) == 0:
        mask[:] = 255

    ref_warp = cv2.warpPerspective(ref, H_r2s, (shot.shape[1], shot.shape[0]))
    furos = detectar_furos(shot, ref_warp, mask, args.raio)

    # Mapeia cada furo p/ o espaço do modelo (normalizado na referência) e pontua.
    furos_norm = []
    for x, y, r, _cl in furos:
        c = warp_pts([(x, y)], H_s2r)[0]
        e = warp_pts([(x + r, y)], H_s2r)[0]
        rref = float(np.hypot(e[0] - c[0], e[1] - c[1]))
        furos_norm.append({"x": c[0] / refW, "y": c[1] / refH, "r": rref / refW})

    res = pontuar(zonas, regra, refW, refH, furos_norm)

    # Anota a foto: zonas (warpadas) + furos + pontos.
    out = shot.copy()
    for z in sorted(zonas, key=lambda z: -(z["geom"].get("w", 0))):
        g = z["geom"]
        if "w" not in g:
            continue
        cantos = [(g["x"], g["y"]), (g["x"] + g["w"], g["y"]),
                  (g["x"] + g["w"], g["y"] + g["h"]), (g["x"], g["y"] + g["h"])]
        pg = warp_pts([(cx * refW, cy * refH) for cx, cy in cantos], H_r2s).astype(np.int32)
        cv2.polylines(out, [pg], True, (0, 180, 0), 2)
    for (x, y, r, cl), d in zip(furos, res["disparos"]):
        cor = (0, 165, 255) if cl else (0, 0, 255)
        cv2.circle(out, (int(x), int(y)), max(10, int(r) + 4), cor, 2)
        cv2.putText(out, str(d["valor"]), (int(x) + 10, int(y) - 10),
                    cv2.FONT_HERSHEY_SIMPLEX, 0.8, (0, 0, 255), 2)
    cv2.imwrite(args.out, out)

    print(f"furos detectados: {res['quantidade']}")
    for i, d in enumerate(res["disparos"], 1):
        flag = " (cluster-suspeito)" if furos[i - 1][3] else ""
        print(f"  #{i}: regiao={d['regiao']} pontos={d['valor']}"
              f"{' NA LINHA' if d['na_linha'] else ''}{flag}")
    print(f"PONTUAÇÃO TOTAL: {res['pontuacaoTotal']}")


if __name__ == "__main__":
    main()
