#!/bin/bash
# VALENDO: desfaz de verdade, devagar, ate o limite da sessao/dia.
# Rode 1 a 2 vezes por dia. Deixe a janela do navegador aberta.
cd "$(dirname "$0")" || exit 1
clear
echo "=============================================="
echo "  RODANDO DE VERDADE (unfollow real)"
echo "=============================================="
echo
echo "Vai desfazer DEVAGAR, respeitando os limites."
echo "Nao feche a janela do navegador enquanto roda."
echo "Para interromper: feche esta janela preta."
echo
node unfollow.mjs --real
echo
read -n 1 -s -r -p "Pressione qualquer tecla para fechar..."
