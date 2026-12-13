import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { Botao } from './base';

/**
 * Paywall CONTEXTUAL: uma folha curta que aparece no PICO DE INTENÇÃO (tentou a
 * 2ª arma, abriu o backup, foi ver a análise de habitualidade), em vez de um
 * desvio seco para a tela de planos. Mostra só o porquê daquele momento e um
 * caminho — assinar o Premium ou filiar-se à liga (que também o libera).
 *
 * Reutilizável: passe o `motivo` do gatilho. O conteúdo é curto e específico,
 * no espírito "resposta positiva em destaque, recusa discreta".
 */
export type MotivoPaywall = 'acervo' | 'backup' | 'habitualidade' | 'geral';

const MOTIVOS: Record<
  MotivoPaywall,
  { icone: keyof typeof Ionicons.glyphMap; titulo: string; sub: string }
> = {
  acervo: {
    icone: 'albums-outline',
    titulo: 'Libere seu acervo inteiro',
    sub: 'No plano grátis só a primeira arma fica ativa. Com o Premium, todas voltam — com CRAF, guias e avisos de cada uma.',
  },
  backup: {
    icone: 'cloud-done-outline',
    titulo: 'Backup na nuvem é Premium',
    sub: 'Garanta que seu acervo nunca se perca e acompanhe você ao trocar de celular.',
  },
  habitualidade: {
    icone: 'stats-chart-outline',
    titulo: 'Acompanhe sua habitualidade',
    sub: 'Controle treinos e competições e saiba exatamente onde você está para manter o registro em dia.',
  },
  geral: {
    icone: 'star-outline',
    titulo: 'Desbloqueie o Premium',
    sub: 'Acervo ilimitado, backup na nuvem e tudo do app liberado.',
  },
};

export function PaywallContextual({
  visivel,
  motivo = 'geral',
  aoFechar,
}: {
  visivel: boolean;
  motivo?: MotivoPaywall;
  aoFechar: () => void;
}) {
  const c = useCores();
  const e = useEstilos(folha);
  const m = MOTIVOS[motivo];

  const ir = (rota: '/premium' | '/filiacao') => {
    aoFechar();
    router.push(rota);
  };

  return (
    <Modal visible={visivel} transparent animationType="slide" onRequestClose={aoFechar}>
      <Pressable style={e.fundo} onPress={aoFechar}>
        <Pressable style={e.folha} onPress={(ev) => ev.stopPropagation()}>
          <View style={e.puxador} />
          <View style={e.coroa}>
            <Ionicons name={m.icone} size={26} color={c.primario} />
          </View>
          <Text style={e.titulo}>{m.titulo}</Text>
          <Text style={e.sub}>{m.sub}</Text>

          <Botao
            titulo="Testar 1 mês grátis"
            icone="gift"
            aoTocar={() => ir('/premium')}
            estilo={{ alignSelf: 'stretch', marginTop: espaco.lg }}
          />
          <Botao
            titulo="Filiar-se à liga (inclui Premium)"
            variante="secundario"
            icone="ribbon-outline"
            aoTocar={() => ir('/filiacao')}
            estilo={{ alignSelf: 'stretch', marginTop: espaco.sm }}
          />
          <Pressable onPress={aoFechar} hitSlop={8} style={e.recusa}>
            <Text style={e.recusaTexto}>Agora não</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    fundo: { flex: 1, backgroundColor: 'rgba(0,0,0,.5)', justifyContent: 'flex-end' },
    folha: {
      backgroundColor: c.fundo,
      borderTopLeftRadius: raio.lg,
      borderTopRightRadius: raio.lg,
      paddingHorizontal: espaco.lg,
      paddingTop: espaco.sm,
      paddingBottom: espaco.xl,
      alignItems: 'center',
    },
    puxador: {
      width: 40,
      height: 4,
      borderRadius: raio.pill,
      backgroundColor: c.borda,
      marginBottom: espaco.lg,
    },
    coroa: {
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: c.primarioFraco,
      alignItems: 'center',
      justifyContent: 'center',
    },
    titulo: { ...tipo.titulo, fontSize: 20, color: c.texto, textAlign: 'center', marginTop: espaco.md },
    sub: {
      ...tipo.corpo,
      color: c.textoMedio,
      textAlign: 'center',
      marginTop: espaco.sm,
      lineHeight: 21,
      maxWidth: 340,
    },
    recusa: { paddingVertical: espaco.md, marginTop: espaco.xs },
    recusaTexto: { ...tipo.subtitulo, color: c.textoFraco },
  });
