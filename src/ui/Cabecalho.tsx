import React from 'react';
import { Animated, Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { Vidro } from './Vidro';
import { scrollYAbas } from './barraAbasScroll';

/** Altura útil do cabeçalho, sem a área segura do topo. */
export const ALTURA_CABECALHO = 60;
const MARGEM_LATERAL = 14;
const RAIO = 22;

/**
 * Cabeçalho único do app: brasão, marca e — quando há para onde voltar — o
 * botão de retorno.
 *
 * Flutua sobre o conteúdo, como a barra de abas, pelo mesmo motivo: vidro sem
 * nada atrás não refrata nada. A `Tela` reserva o espaço correspondente no
 * topo, então a lista começa abaixo dele e passa por trás ao rolar.
 */
export function Cabecalho({
  voltar,
  acao,
  titulo,
}: {
  /** Mostra o botão de retorno. Telas de aba não passam nada. */
  voltar?: boolean;
  /** Canto direito: editar, compartilhar, marcar como lido… */
  acao?: React.ReactNode;
  /** Subtítulo discreto sob a marca, para telas empilhadas. */
  titulo?: string;
}) {
  const c = useCores();
  const h = useEstilos(folha);
  const superior = useSafeAreaInsets().top;

  // Telas empilhadas (com "voltar"): cabeçalho de vidro adaptativo, FIXO, com
  // cores do tema — o botão de retorno e as ações de cada tela precisam ser
  // legíveis sobre o vidro claro/escuro.
  if (voltar) {
    return (
      <View style={[h.raiz, { paddingTop: superior + 6 }]} pointerEvents="box-none">
        <Vidro raioCanto={RAIO} material="regular" estilo={h.barraVidro}>
          <View style={h.conteudo}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Voltar"
              onPress={() => router.back()}
              hitSlop={10}
              style={({ pressed }) => [h.voltar, pressed && { opacity: 0.6 }]}
            >
              <Ionicons name="chevron-back" size={22} color={c.primario} />
            </Pressable>
            {/* O título é o que a pessoa está fazendo ("Nova arma", "Editar
                documento"…). Sem título, cai na marca (telas não-formulário). */}
            <View style={h.marcaBloco}>
              <Text style={h.tituloPagina} numberOfLines={1}>
                {titulo ?? 'CARTEIRA CAC'}
              </Text>
            </View>
            <View style={h.acao}>{acao}</View>
          </View>
        </Vidro>
      </View>
    );
  }

  // Telas de aba: cabeçalho PRETO que acompanha o scroll como o topo da "folha"
  // — sobe junto com o conteúdo (sai pelo topo) e ENCOLHE conforme rola; ao
  // subir, volta. Dirigido pelo deslocamento real do scroll (scrollYAbas), não
  // por um toggle. O deslize é 1:1 com o scroll até o cabeçalho sumir.
  const fim = superior + 6 + ALTURA_CABECALHO;
  const desliza = scrollYAbas.interpolate({
    inputRange: [0, fim],
    outputRange: [0, -fim],
    extrapolateLeft: 'clamp',
    extrapolateRight: 'clamp',
  });
  const escala = scrollYAbas.interpolate({
    inputRange: [0, fim],
    outputRange: [1, 0.9],
    extrapolate: 'clamp',
  });

  return (
    <View style={[h.raiz, { paddingTop: superior + 6 }]} pointerEvents="box-none">
      <Animated.View style={{ transform: [{ translateY: desliza }, { scale: escala }] }}>
        <View style={h.barraPreta}>
          <View style={h.conteudo}>
            <Image
              source={require('../../assets/logo.png')}
              style={h.brasao}
              resizeMode="contain"
              accessibilityLabel="Carteira CAC"
            />
            <View style={h.marcaBloco}>
              <Text style={[h.marca, { color: '#FFFFFF' }]} numberOfLines={1}>
                CARTEIRA CAC
              </Text>
            </View>
            <View style={h.acao}>{acao}</View>
          </View>
        </View>
      </Animated.View>
    </View>
  );
}

/** Espaço que o conteúdo precisa deixar livre no topo. */
export function useFolgaCabecalho(): number {
  const superior = useSafeAreaInsets().top;
  return superior + 6 + ALTURA_CABECALHO + espaco.md;
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    raiz: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      zIndex: 10,
      paddingHorizontal: MARGEM_LATERAL,
    },
    // Header de vidro adaptativo (telas internas, com botão voltar).
    barraVidro: {
      height: ALTURA_CABECALHO,
      ...Platform.select({
        ios: {
          shadowColor: c.nome === 'claro' ? c.sombra : '#000',
          shadowOpacity: c.nome === 'claro' ? 0.1 : 0.3,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 5 },
        },
        default: { elevation: 8 },
      }),
    },
    // Header preto das telas de aba (coerente com a barra de abas), nos 2 temas.
    barraPreta: {
      height: ALTURA_CABECALHO,
      backgroundColor: 'rgba(0,0,0,0.85)',
      borderRadius: RAIO,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: 'rgba(255,255,255,0.09)',
      overflow: 'hidden',
      ...Platform.select({
        ios: {
          shadowColor: '#000',
          shadowOpacity: 0.3,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 6 },
        },
        default: { elevation: 10 },
      }),
    },
    conteudo: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.md,
      paddingHorizontal: espaco.md,
    },
    voltar: {
      width: 32,
      height: 32,
      borderRadius: raio.sm,
      alignItems: 'center',
      justifyContent: 'center',
      marginLeft: -4,
    },
    brasao: {
      width: 38,
      height: 38,
    },
    marcaBloco: { flex: 1 },
    marca: { ...tipo.marca, fontSize: 13, letterSpacing: 2.6, color: c.texto },
    // Título de página (telas de formulário): peso de título, sem a entreletra
    // larga da marca — "Nova arma", "Editar documento"…
    tituloPagina: { ...tipo.titulo, fontSize: 17, color: c.texto },
    subtitulo: { ...tipo.legenda, fontSize: 10.5, color: c.textoFraco, marginTop: 1 },
    acao: { minWidth: 26, alignItems: 'flex-end' },
  });
