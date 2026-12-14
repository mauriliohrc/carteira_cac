#!/bin/bash
# Instala tudo. Rode SO UMA VEZ, no primeiro uso.
cd "$(dirname "$0")" || exit 1
clear
echo "=============================================="
echo "  INSTALANDO (so na primeira vez)"
echo "=============================================="
echo
npm install
echo
echo ">> baixando o navegador (pode demorar 1-2 min)..."
npx playwright install chromium
echo
echo "=============================================="
echo "  PRONTO! Agora abra o arquivo: 2-LOGIN"
echo "=============================================="
echo
echo "Pode fechar esta janela."
read -n 1 -s -r -p "Pressione qualquer tecla para fechar..."
