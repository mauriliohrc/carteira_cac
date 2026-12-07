import React, { useCallback, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { verificarVersao } from '@/versao/api';

/**
 * Banner VERMELHO de "app desatualizado". Aparece só quando a versão instalada é
 * menor que a disponível na loja (configurada no backoffice, por plataforma).
 * Ao tocar, abre a página de download. Discreto quando não há nada a fazer:
 * renderiza `null`. Não é dispensável de propósito — some sozinho quando o
 * usuário atualiza.
 */
export function BannerAtualizacao() {
  const c = useCores();
  const e = useEstilos(folha);
  const [url, setUrl] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let vivo = true;
      verificarVersao()
        .then((s) => {
          if (vivo) setUrl(s.desatualizado ? s.url : null);
        })
        .catch(() => {});
      return () => {
        vivo = false;
      };
    }, [])
  );

  if (!url) return null;

  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => void Linking.openURL(url).catch(() => {})}
      style={({ pressed }) => [e.banner, pressed ? { opacity: 0.85 } : null]}
    >
      <Ionicons name="warning" size={18} color={c.sobrePrimario} />
      <View style={{ flex: 1 }}>
        <Text style={e.titulo}>Seu app está desatualizado</Text>
        <Text style={e.sub}>Toque para atualizar e ter as novidades e correções.</Text>
      </View>
      <Ionicons name="download-outline" size={18} color={c.sobrePrimario} />
    </Pressable>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.sm,
      backgroundColor: c.perigo,
      borderRadius: raio.md,
      padding: espaco.md,
      marginBottom: espaco.md,
    },
    titulo: { ...tipo.subtitulo, color: c.sobrePrimario },
    sub: { ...tipo.legenda, color: c.sobrePrimario, opacity: 0.9, marginTop: 1 },
  });
