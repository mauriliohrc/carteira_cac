#!/usr/bin/env python3
"""
Alinhamento do MODELO sobre a FOTO do atirador (homografia por ORB).

Dada a foto do atirador e a imagem de referência do modelo, acha a homografia
reference -> foto e devolve os 4 CANTOS da referência projetados na foto, em
coords normalizadas 0..1. O backoffice usa esses cantos pra encaixar o quad do
modelo (as zonas vêm junto, por serem normalizadas na referência).

Saída: JSON em stdout -> {"ok":true,"cantos":[[x,y]*4],"inliers":N} ou {"ok":false}.
Uso: python alinhar.py <foto> <referencia>
"""
import json
import sys

import cv2
import numpy as np

LARG = 1500  # largura de trabalho da foto


def main():
    if len(sys.argv) < 3:
        print(json.dumps({"ok": False, "erro": "args"}))
        return
    foto_p, ref_p = sys.argv[1], sys.argv[2]
    ref = cv2.imread(ref_p, cv2.IMREAD_GRAYSCALE)
    foto = cv2.imread(foto_p, cv2.IMREAD_GRAYSCALE)
    if ref is None or foto is None:
        print(json.dumps({"ok": False, "erro": "imagem"}))
        return

    # Reescala a foto p/ largura de trabalho (ORB mais estável e rápido).
    fh, fw = foto.shape[:2]
    novoW = LARG
    novoH = round(fh / (fw / novoW))
    foto = cv2.resize(foto, (novoW, novoH), interpolation=cv2.INTER_AREA)
    rh, rw = ref.shape[:2]

    orb = cv2.ORB_create(6000)
    k1, d1 = orb.detectAndCompute(ref, None)
    k2, d2 = orb.detectAndCompute(foto, None)
    if d1 is None or d2 is None or len(k1) < 8 or len(k2) < 8:
        print(json.dumps({"ok": False, "erro": "sem_features"}))
        return

    bf = cv2.BFMatcher(cv2.NORM_HAMMING)
    matches = bf.knnMatch(d1, d2, k=2)
    bons = [m for m, n in matches if m.distance < 0.75 * n.distance]
    if len(bons) < 12:
        print(json.dumps({"ok": False, "erro": "poucos_matches", "matches": len(bons)}))
        return

    src = np.float32([k1[m.queryIdx].pt for m in bons]).reshape(-1, 1, 2)
    dst = np.float32([k2[m.trainIdx].pt for m in bons]).reshape(-1, 1, 2)
    H, inl = cv2.findHomography(src, dst, cv2.RANSAC, 5.0)
    if H is None:
        print(json.dumps({"ok": False, "erro": "homografia"}))
        return

    cantos_ref = np.float32([[0, 0], [rw, 0], [rw, rh], [0, rh]]).reshape(-1, 1, 2)
    cantos = cv2.perspectiveTransform(cantos_ref, H).reshape(-1, 2)
    cantos_norm = [[float(x / novoW), float(y / novoH)] for x, y in cantos]

    print(json.dumps({"ok": True, "cantos": cantos_norm, "inliers": int(inl.sum()),
                      "matches": len(bons)}))


if __name__ == "__main__":
    main()
