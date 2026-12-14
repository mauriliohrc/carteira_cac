#!/bin/bash
# Abre o navegador para VOCE logar no Instagram manualmente.
# A sessao fica salva; nao precisa repetir nas proximas vezes.
cd "$(dirname "$0")" || exit 1
clear
echo "=============================================="
echo "  LOGIN NO INSTAGRAM (manual)"
echo "=============================================="
echo
echo "Vai abrir uma janela do navegador."
echo "Faca login VOCE MESMO (usuario, senha e 2FA)."
echo "Quando o feed aparecer, volte nesta janela preta"
echo "e pressione ENTER."
echo
node unfollow.mjs --login-only
echo
read -n 1 -s -r -p "Pressione qualquer tecla para fechar..."
