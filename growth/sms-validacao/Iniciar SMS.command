#!/bin/bash
# Duplo-clique: sobe o app e abre no navegador. Celular no USB (depuração ligada).
cd "$(dirname "$0")" || exit 1
export PATH="/Users/bad/Library/Android/sdk/platform-tools:$PATH"
clear
echo "=============================================="
echo "  SMS Validacao — Carteira CAC"
echo "=============================================="
echo
echo "Abrindo o app no navegador (http://localhost:7812)…"
echo "Deixe esta janela aberta enquanto usa."
echo "Para encerrar: feche esta janela."
echo
( sleep 1.5; open "http://localhost:7812" ) &
node app.mjs
