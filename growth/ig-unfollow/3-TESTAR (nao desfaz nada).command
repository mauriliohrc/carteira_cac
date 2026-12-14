#!/bin/bash
# Modo simulacao: mostra QUEM seria removido, mas NAO desfaz nada.
# Use sempre antes do passo 4.
cd "$(dirname "$0")" || exit 1
clear
echo "=============================================="
echo "  TESTE (DRY-RUN) - nao desfaz ninguem"
echo "=============================================="
echo
node unfollow.mjs --dry
echo
read -n 1 -s -r -p "Pressione qualquer tecla para fechar..."
