import { useState } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { NovaAnalise } from './NovaAnalise';
import { Historico } from './Historico';

type Aba = 'analisar' | 'historico';

export function Analise() {
  const [aba, setAba] = useState<Aba>('analisar');

  // Cabeçalho (título + explicação + seletor) vai DENTRO do scroll de cada
  // tela, pra deslizar junto com o conteúdo (não fica fixo). Some no fluxo.
  const cabecalho = <CabecalhoAlvo aba={aba} aoTrocar={setAba} />;

  return (
    <View style={{ flex: 1 }}>
      {aba === 'analisar' ? (
        <NovaAnalise cabecalho={cabecalho} />
      ) : (
        <Historico visivel cabecalho={cabecalho} />
      )}
    </View>
  );
}

function CabecalhoAlvo({ aba, aoTrocar }: { aba: Aba; aoTrocar: (a: Aba) => void }) {
  const s = useEstilos(folha);
  return (
    <View style={s.cabecalho}>
      <Text style={s.titulo}>Análise de Alvo</Text>
      <Text style={s.sub}>
        Aqui você vê a análise do seu alvo, como corrigir os fundamentos do tiro e dicas de
        exercícios.
      </Text>
      <View style={s.seletor}>
        <Segmento rotulo="Analisar" icone="locate-outline" ativo={aba === 'analisar'} aoTocar={() => aoTrocar('analisar')} />
        <Segmento rotulo="Histórico" icone="time-outline" ativo={aba === 'historico'} aoTocar={() => aoTrocar('historico')} />
      </View>
    </View>
  );
}

function Segmento({
  rotulo,
  icone,
  ativo,
  aoTocar,
}: {
  rotulo: string;
  icone: keyof typeof Ionicons.glyphMap;
  ativo: boolean;
  aoTocar: () => void;
}) {
  const c = useCores();
  const s = useEstilos(folha);
  const nome = (ativo ? icone.replace(/-outline$/, '') : icone) as keyof typeof Ionicons.glyphMap;
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: ativo }}
      onPress={aoTocar}
      style={({ pressed }) => [s.segmento, ativo ? s.segmentoAtivo : null, pressed ? { opacity: 0.7 } : null]}
    >
      <Ionicons name={nome} size={15} color={ativo ? c.texto : c.textoFraco} />
      <Text style={[s.segmentoTexto, ativo ? s.segmentoTextoAtivo : null]} numberOfLines={1}>
        {rotulo}
      </Text>
    </Pressable>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    cabecalho: { marginBottom: espaco.md },
    titulo: { ...tipo.telaTitulo, color: c.texto },
    sub: { ...tipo.corpo, color: c.textoMedio, marginTop: 4 },
    seletor: {
      flexDirection: 'row',
      gap: 4,
      marginTop: espaco.lg,
      padding: 4,
      borderRadius: raio.pill,
      backgroundColor: c.nome === 'claro' ? c.superficieAlta : c.superficie,
    },
    segmento: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 9,
      borderRadius: raio.pill,
    },
    segmentoAtivo: {
      backgroundColor: c.nome === 'claro' ? '#FFFFFF' : c.superficieAlta,
      ...Platform.select({
        ios: { shadowColor: '#000', shadowOpacity: c.nome === 'claro' ? 0.1 : 0.3, shadowRadius: 5, shadowOffset: { width: 0, height: 2 } },
        default: { elevation: 2 },
      }),
    },
    segmentoTexto: { fontSize: 13, fontWeight: '600', color: c.textoFraco, flexShrink: 1 },
    segmentoTextoAtivo: { color: c.texto },
  });
