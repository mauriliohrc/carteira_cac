import React, { useEffect, useRef } from 'react';
import { Animated, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
// O expo-router carrega sua própria cópia do bottom-tabs; este é o caminho público.
import type { BottomTabBarProps } from 'expo-router/tabs';

import { espaco, useCores, useEstilos, type Paleta } from '@/tema';
import { compactoAbas } from './barraAbasScroll';

/** Altura útil da barra, sem a área segura. */
export const ALTURA_BARRA = 64;
const RAIO = ALTURA_BARRA / 2;
const FOLGA_INTERNA = 6;
/** Largura de cada aba na pílula (só ícones): define a largura total, de conteúdo. */
const LARGURA_ABA = 60;

/**
 * Barra de abas flutuante, estilo Instagram (redesign Liquid Glass): uma pílula
 * translúcida, SÓ ÍCONES, que não ocupa a largura toda — fica centrada e some
 * pouco espaço, deixando mais conteúdo à mostra. A aba ativa vive numa "bolha"
 * (cápsula de vidro) que desliza entre as posições.
 *
 * Ao rolar para baixo a barra encolhe e esmaece (mais conteúdo); ao rolar para
 * cima volta ao tamanho — dirigido por `compactoAbas` (ver barraAbasScroll).
 * Todas as abas são iguais: não há mais destaque central.
 */
/** Ícone de uma aba: `ion` (Ionicons, preenche quando ativo) ou `mci`
 *  (MaterialCommunityIcons, ex.: a pistola — só a cor muda entre ativo/inativo). */
export interface IconeAba {
  lib: 'ion' | 'mci';
  nome: string;
}

export interface PropsBarraAbas extends BottomTabBarProps {
  /** Nome da rota → ícone da aba. */
  icones: Record<string, IconeAba>;
}

export function BarraAbas({ state, descriptors, navigation, icones }: PropsBarraAbas) {
  const b = useEstilos(folha);
  const insets = useSafeAreaInsets();
  const inferior = insets.bottom;

  const rotasVisiveis = state.routes.filter((r) => icones[r.name]);
  const rotaAtiva = state.routes[state.index];
  const indiceAtivo = rotasVisiveis.findIndex((r) => r.key === rotaAtiva?.key);

  const deslocamento = useRef(new Animated.Value(0)).current;
  const primeiraMedida = useRef(true);

  const paddingBottom = Math.max(inferior, 10);

  useEffect(() => {
    if (indiceAtivo < 0) return;
    // Largura fixa por aba → a bolha ancora exatamente sob o ícone (sem depender
    // de medição, que incluía o padding do trilho e desalinhava).
    const destino = indiceAtivo * LARGURA_ABA;
    if (primeiraMedida.current) {
      primeiraMedida.current = false;
      deslocamento.setValue(destino);
      return;
    }
    Animated.spring(deslocamento, {
      toValue: destino,
      useNativeDriver: true,
      stiffness: 220,
      damping: 26,
      mass: 0.9,
    }).start();
  }, [deslocamento, indiceAtivo]);

  // Encolher ao rolar (só transform/opacity → driver nativo).
  const escala = compactoAbas.interpolate({ inputRange: [0, 1], outputRange: [1, 0.82] });
  const recuo = compactoAbas.interpolate({ inputRange: [0, 1], outputRange: [0, 10] });
  const opacidade = compactoAbas.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] });

  return (
    <View style={[b.raiz, { paddingBottom }]} pointerEvents="box-none">
      <Animated.View
        style={{
          transform: [{ translateY: recuo }, { scale: escala }],
          opacity: opacidade,
        }}
      >
        {/* Pílula quase opaca: preta no tema escuro, branca no claro (ícones
            pretos / verde da identidade na seleção). Não é mais vidro adaptativo. */}
        <View style={b.barra}>
            <View style={b.trilho}>
              {indiceAtivo >= 0 ? (
                <Animated.View
                  pointerEvents="none"
                  style={[
                    b.capsulaSlot,
                    { width: LARGURA_ABA, transform: [{ translateX: deslocamento }] },
                  ]}
                >
                  {/* Bolha da aba ativa: um fundo limpo e sutil (estilo IG), não
                      um vidro aninhado — que ficava turvo sobre a barra. */}
                  <View style={b.capsula} />
                </Animated.View>
              ) : null}

              {rotasVisiveis.map((rota) => {
                const opcoes = descriptors[rota.key].options;
                const ativo = rota.key === rotaAtiva?.key;
                const rotulo =
                  typeof opcoes.tabBarLabel === 'string'
                    ? opcoes.tabBarLabel
                    : (opcoes.title ?? rota.name);

                const aoTocar = () => {
                  const evento = navigation.emit({
                    type: 'tabPress',
                    target: rota.key,
                    canPreventDefault: true,
                  });
                  if (!ativo && !evento.defaultPrevented) {
                    navigation.navigate(rota.name, rota.params);
                  }
                };

                return (
                  <Pressable
                    key={rota.key}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: ativo }}
                    accessibilityLabel={opcoes.tabBarAccessibilityLabel ?? rotulo}
                    onPress={aoTocar}
                    onLongPress={() => navigation.emit({ type: 'tabLongPress', target: rota.key })}
                    style={b.aba}
                  >
                    <ItemAba
                      ativo={ativo}
                      icone={icones[rota.name] ?? { lib: 'ion', nome: 'ellipse' }}
                      badge={opcoes.tabBarBadge}
                    />
                  </Pressable>
                );
              })}
            </View>
        </View>
      </Animated.View>
    </View>
  );
}

function ItemAba({
  ativo,
  icone,
  badge,
}: {
  ativo: boolean;
  icone: IconeAba;
  badge?: number | string;
}) {
  const b = useEstilos(folha);
  const c = useCores();
  const escala = useRef(new Animated.Value(ativo ? 1 : 0)).current;

  useEffect(() => {
    Animated.spring(escala, {
      toValue: ativo ? 1 : 0,
      useNativeDriver: true,
      stiffness: 260,
      damping: 22,
    }).start();
  }, [ativo, escala]);

  // Cor do ícone por tema:
  //  • ESCURO: branco nos dois estados (barra preta) — inalterado.
  //  • CLARO: barra branca → ícone preto quando inativo e verde escuro (acento da
  //    identidade) quando ativo, sobre a bolha verde clarinho.
  // A seleção também se mostra pelo CONTORNO→PREENCHIDO (Ionicons); a pistola
  // (MCI) não tem contorno, então sinaliza só pela cor.
  const cor = c.nome === 'claro' ? (ativo ? c.primario : c.texto) : '#FFFFFF';

  return (
    <Animated.View
      style={{
        // Correção óptica: os glifos assentavam ~1,5px baixos no quadro (a
        // margem de cima parecia maior). Fácil de calibrar se precisar.
        transform: [
          { translateY: -1.5 },
          { scale: escala.interpolate({ inputRange: [0, 1], outputRange: [1, 1.12] }) },
        ],
      }}
    >
      {icone.lib === 'mci' ? (
        <MaterialCommunityIcons
          name={icone.nome as keyof typeof MaterialCommunityIcons.glyphMap}
          size={28}
          color={cor}
        />
      ) : (
        <Ionicons
          name={(ativo ? icone.nome : `${icone.nome}-outline`) as keyof typeof Ionicons.glyphMap}
          size={28}
          color={cor}
        />
      )}
      {badge ? (
        <View style={b.badge}>
          <Text style={b.badgeTexto}>{badge}</Text>
        </View>
      ) : null}
    </Animated.View>
  );
}

const folha = (c: Paleta) => {
  const claro = c.nome === 'claro';
  return StyleSheet.create({
    raiz: {
      position: 'absolute',
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
    },
    barra: {
      height: ALTURA_BARRA,
      // Largura de conteúdo (não estica): a pílula só ocupa o necessário.
      alignSelf: 'center',
      // CLARO: branca quase opaca; ESCURO: preta quase opaca (inalterado).
      backgroundColor: claro ? 'rgba(255,255,255,0.96)' : 'rgba(0,0,0,0.85)',
      borderRadius: RAIO,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: claro ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.09)',
      overflow: 'hidden',
      ...Platform.select({
        ios: {
          shadowColor: '#000',
          shadowOpacity: 0.3,
          shadowRadius: 22,
          shadowOffset: { width: 0, height: 10 },
        },
        default: { elevation: 12 },
      }),
    },
    // altura explícita: sem ela o conteúdo subia pro topo da pílula (ícones
    // colados em cima) e a bolha, que usa top/bottom, calculava errado.
    trilho: { flexDirection: 'row', alignItems: 'center', height: ALTURA_BARRA, paddingHorizontal: 6 },
    capsulaSlot: {
      position: 'absolute',
      top: FOLGA_INTERNA,
      bottom: FOLGA_INTERNA,
      left: 6,
      paddingHorizontal: 6,
    },
    capsula: {
      flex: 1,
      borderRadius: (ALTURA_BARRA - 2 * FOLGA_INTERNA) / 2,
      // Indicador da aba ativa: CLARO = verde clarinho (identidade); ESCURO =
      // bolha cinza clara sobre a barra preta (inalterado).
      backgroundColor: claro ? '#86EFAC' : 'rgba(255,255,255,0.3)',
    },
    aba: { width: LARGURA_ABA, height: ALTURA_BARRA, alignItems: 'center', justifyContent: 'center' },
    badge: {
      position: 'absolute',
      top: -5,
      right: -9,
      minWidth: 15,
      height: 15,
      paddingHorizontal: 3,
      borderRadius: 8,
      backgroundColor: c.perigo,
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1.5,
      // Contorno na cor da barra p/ destacar o badge (branco no claro, preto no escuro).
      borderColor: claro ? 'rgba(255,255,255,0.96)' : 'rgba(0,0,0,0.85)',
    },
    badgeTexto: { fontSize: 9, fontWeight: '800', color: '#FFF', includeFontPadding: false },
  });
};

/** Espaço que as telas precisam deixar livre no rodapé. */
export function useFolgaBarra(): number {
  const inferior = useSafeAreaInsets().bottom;
  return ALTURA_BARRA + Math.max(inferior, 10) + espaco.md;
}
