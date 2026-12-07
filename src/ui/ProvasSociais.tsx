import React from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';

/**
 * PROVA SOCIAL — a autoridade por trás do Carteira CAC, em duas linhas enxutas.
 * De propósito discreta (não um banner): reforça confiança nas telas de maior
 * intenção (liga, serviço, presente) sem poluir. Números fixos — são a tese da
 * marca, não métrica que oscila; atualize AQUI quando a operação crescer.
 */
export function ProvasSociais({ estilo }: { estilo?: StyleProp<ViewStyle> }) {
  const c = useCores();
  const e = useEstilos(folha);

  return (
    <View style={[e.cartao, estilo]}>
      <View style={e.linha}>
        <Ionicons name="shield-checkmark-outline" size={16} color={c.primario} />
        <Text style={e.texto}>
          <Text style={e.forte}>+10 anos</Text> no mercado de tiro — clube, despachante, assessoria
          jurídica e competições
        </Text>
      </View>
      <View style={e.linha}>
        <Ionicons name="people-outline" size={16} color={c.primario} />
        <Text style={e.texto}>
          <Text style={e.forte}>+5.000 clientes</Text> atendidos em todo o Brasil
        </Text>
      </View>
    </View>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    cartao: {
      gap: espaco.sm,
      paddingVertical: espaco.md,
      paddingHorizontal: espaco.md,
      borderRadius: raio.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      backgroundColor: c.superficie,
    },
    linha: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
    texto: { ...tipo.legenda, color: c.textoMedio, flex: 1, lineHeight: 16 },
    forte: { color: c.texto, fontWeight: '800' },
  });
