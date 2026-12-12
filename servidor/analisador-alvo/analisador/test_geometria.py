"""Teste rápido da pontuação por geometria (roda com: python -m analisador.test_geometria)."""
from analisador.geometria import pontuar

# Alvo sintético: 4 anéis concêntricos no centro (0.5,0.5). ordem maior = interno.
ZONAS = [
    {"id": "a", "tipo": "PONTUACAO", "valor": 7, "forma": "CIRCULO", "geom": {"cx": 0.5, "cy": 0.5, "r": 0.40}, "ordem": 1},
    {"id": "b", "tipo": "PONTUACAO", "valor": 8, "forma": "CIRCULO", "geom": {"cx": 0.5, "cy": 0.5, "r": 0.30}, "ordem": 2},
    {"id": "c", "tipo": "PONTUACAO", "valor": 9, "forma": "CIRCULO", "geom": {"cx": 0.5, "cy": 0.5, "r": 0.20}, "ordem": 3},
    {"id": "d", "tipo": "PONTUACAO", "valor": 10, "forma": "CIRCULO", "geom": {"cx": 0.5, "cy": 0.5, "r": 0.10}, "ordem": 4},
]
W = H = 1000.0


def val(fx, fy, fr, regra="MAIOR"):
    return pontuar(ZONAS, regra, W, H, [{"x": fx, "y": fy, "r": fr}])["disparos"][0]["valor"]


def main():
    casos = []
    # Centro -> 10
    casos.append(("centro", val(0.5, 0.5, 0.005), 10))
    # 250px do centro (entre r=200 e r=300) -> 8
    casos.append(("meio 8", val(0.5, 0.25, 0.005), 8))
    # Fora de tudo -> 0
    casos.append(("fora", val(0.5, 0.95, 0.005), 0))
    # Na divisa 9/8 (dist=200px) com furo que cruza -> MAIOR=9
    casos.append(("linha MAIOR", val(0.5, 0.30, 0.02, "MAIOR"), 9))
    casos.append(("linha MENOR", val(0.5, 0.30, 0.02, "MENOR"), 8))
    casos.append(("linha INTERNA", val(0.5, 0.30, 0.02, "INTERNA"), 9))
    casos.append(("linha EXTERNA", val(0.5, 0.30, 0.02, "EXTERNA"), 8))

    # Independência da ordem de desenho: centro (vale 10) desenhado PRIMEIRO
    # (ordem baixa) e o maior (vale 8) por cima (ordem alta). Deve contar 10.
    zonas_embaralhadas = [
        {"id": "centro", "tipo": "PONTUACAO", "valor": 10, "forma": "CIRCULO", "geom": {"cx": 0.5, "cy": 0.5, "r": 0.10}, "ordem": 1},
        {"id": "grande", "tipo": "PONTUACAO", "valor": 8, "forma": "CIRCULO", "geom": {"cx": 0.5, "cy": 0.5, "r": 0.30}, "ordem": 99},
    ]
    centro10 = pontuar(zonas_embaralhadas, "MAIOR", W, H, [{"x": 0.5, "y": 0.5, "r": 0.005}])["disparos"][0]["valor"]
    casos.append(("centro vence o maior (ordem embaralhada)", centro10, 10))

    # Vence por VALOR, não por área: zona GRANDE vale 10, zona pequena vale 8,
    # furo dentro das duas -> conta 10 (maior pontuação, mesmo sendo a maior área).
    zonas_valor = [
        {"id": "g", "tipo": "PONTUACAO", "valor": 10, "forma": "CIRCULO", "geom": {"cx": 0.5, "cy": 0.5, "r": 0.30}, "ordem": 1},
        {"id": "p", "tipo": "PONTUACAO", "valor": 8, "forma": "CIRCULO", "geom": {"cx": 0.5, "cy": 0.5, "r": 0.10}, "ordem": 2},
    ]
    vv = pontuar(zonas_valor, "MAIOR", W, H, [{"x": 0.5, "y": 0.5, "r": 0.005}])["disparos"][0]["valor"]
    casos.append(("maior valor vence maior área", vv, 10))

    # 3 zonas de PUNIÇÃO sobrepostas -> vence a maior punição (mais negativa).
    zonas_pun = [
        {"id": "a", "tipo": "PUNICAO", "valor": -3, "forma": "CIRCULO", "geom": {"cx": 0.5, "cy": 0.5, "r": 0.30}, "ordem": 1},
        {"id": "b", "tipo": "PUNICAO", "valor": -10, "forma": "CIRCULO", "geom": {"cx": 0.5, "cy": 0.5, "r": 0.20}, "ordem": 2},
        {"id": "c", "tipo": "PUNICAO", "valor": -5, "forma": "CIRCULO", "geom": {"cx": 0.5, "cy": 0.5, "r": 0.10}, "ordem": 3},
    ]
    pp = pontuar(zonas_pun, "MAIOR", W, H, [{"x": 0.5, "y": 0.5, "r": 0.005}])["disparos"][0]["valor"]
    casos.append(("maior punição vence (3 zonas)", pp, -10))

    ok = True
    for nome, got, esperado in casos:
        marca = "OK " if got == esperado else "FALHOU"
        if got != esperado:
            ok = False
        print(f"[{marca}] {nome}: got={got} esperado={esperado}")
    print("TODOS OK" if ok else "HOUVE FALHAS")


if __name__ == "__main__":
    main()
