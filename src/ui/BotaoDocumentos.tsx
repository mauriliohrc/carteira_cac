import React from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';

import { useEstilos, type Paleta } from '@/tema';

/**
 * Botão "Meus documentos" para o slot `acao` do cabeçalho, ao lado do "Mais".
 * Os documentos pessoais deixaram de ser uma aba (a tab bar ficou só com os
 * destinos de uso diário); o acesso agora mora aqui, empilhado como o "Mais".
 */
export function BotaoDocumentos() {
  const s = useEstilos(folha);
  return (
    <Pressable
      onPress={() => router.push('/pessoais')}
      hitSlop={8}
      accessibilityLabel="Meus documentos"
      style={s.raiz}
    >
      {/* Branco: vive no cabeçalho preto das telas de aba. */}
      <Ionicons name="person-outline" size={22} color="#FFFFFF" />
    </Pressable>
  );
}

const folha = (_c: Paleta) =>
  StyleSheet.create({
    raiz: { width: 26, height: 26, alignItems: 'center', justifyContent: 'center' },
  });
