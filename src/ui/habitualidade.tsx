import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { isoParaBR } from '@/lib/data';
import { GRUPO_POR_VALOR, TIPO_SESSAO_POR_VALOR } from '@/domain/catalogos';
import {
  MINIMO_POR_GRUPO,
  type ProgressoGenerico,
  type ProgressoGrupo,
  type ProgressoHabitualidade,
} from '@/domain/habitualidade';
import type { Habitualidade } from '@/domain/tipos';
import { Etiqueta } from './base';

/**
 * Semáforo de três degraus: em dia, começou, não começou.
 *
 * Verde só quando o grupo tem as 8 — não existe "quase em dia" perante a
 * fiscalização, então o latão cobre todo o meio do caminho e o vermelho fica
 * para quem não registrou nada nos 12 meses.
 */
export function corDoGrupo(
  p: { cumprido: boolean; feitas: number },
  c: Paleta
): { cor: string; fundo: string } {
  if (p.cumprido) return { cor: c.primario, fundo: c.primarioFraco };
  if (p.feitas === 0) return { cor: c.perigo, fundo: c.perigoFraco };
  return { cor: c.aviso, fundo: c.avisoFraco };
}

/**
 * As 8 sessões como 8 marcas contáveis, e não como barra de porcentagem.
 *
 * A exigência é um número inteiro e pequeno: o atirador quer bater o olho e
 * saber quantas faltam, não ler "62%". Por isso a marca é discreta e conta —
 * as cheias à esquerda, as vazias à direita.
 */
export function Marcas({ feitas, cor }: { feitas: number; cor: string }) {
  const h = useEstilos(folha);
  return (
    <View style={h.marcas}>
      {Array.from({ length: MINIMO_POR_GRUPO }, (_, i) => (
        <View
          key={i}
          style={[h.marca, i < feitas ? { backgroundColor: cor, borderColor: cor } : null]}
        />
      ))}
    </View>
  );
}

/**
 * Uma linha do andamento: grupo (ou a exigência genérica), contagem, marcas e
 * o que isso significa. O `rotulo` sobrescreve o nome — usado pelo genérico,
 * que não tem grupo balístico a exibir.
 */
export function LinhaGrupo({
  progresso,
  rotulo,
}: {
  progresso: ProgressoGrupo | ProgressoGenerico;
  rotulo?: string;
}) {
  const c = useCores();
  const h = useEstilos(folha);
  const { cor, fundo } = corDoGrupo(progresso, c);
  const nome =
    rotulo ??
    ('grupo' in progresso ? GRUPO_POR_VALOR[progresso.grupo]?.curto ?? progresso.grupo : 'Habitualidade');
  const extras = Math.max(0, progresso.feitas - MINIMO_POR_GRUPO);

  const situacao = progresso.cumprido
    ? `Em dia até ${isoParaBR(progresso.perdeEm)}`
    : progresso.feitas === 0
      ? 'Nenhuma sessão no período em vigor'
      : `Faltam ${progresso.faltam}`;

  return (
    <View style={[h.linha, { borderLeftColor: cor, backgroundColor: fundo }]}>
      <View style={h.linhaTopo}>
        <Ionicons
          name={progresso.cumprido ? 'checkmark-circle' : 'ellipse-outline'}
          size={15}
          color={cor}
        />
        <Text style={h.grupoNome} numberOfLines={1}>
          {nome}
        </Text>
        <Text style={[h.contagem, { color: cor }]}>
          {Math.min(progresso.feitas, MINIMO_POR_GRUPO)}/{MINIMO_POR_GRUPO}
        </Text>
        {extras ? <Text style={h.extras}>+{extras}</Text> : null}
      </View>

      <Marcas feitas={progresso.feitas} cor={cor} />

      <View style={h.linhaRodape}>
        <Text style={[h.situacao, { color: cor }]} numberOfLines={1}>
          {situacao}
        </Text>
        <Text style={h.ultima}>
          {progresso.ultima ? `última ${isoParaBR(progresso.ultima)}` : '—'}
        </Text>
      </View>
    </View>
  );
}

/**
 * Resumo de uma linha para o painel: um ponto por grupo exigido, na cor do
 * semáforo. Cabe no canto do olho e leva para a aba com um toque.
 */
export function ResumoHabitualidade({
  progresso,
  aoTocar,
  aoRegistrar,
}: {
  progresso: ProgressoHabitualidade;
  aoTocar: () => void;
  /** Atalho para registrar direto do painel, sem passar pela aba. */
  aoRegistrar?: () => void;
}) {
  const c = useCores();
  const h = useEstilos(folha);
  const g = progresso.generico;
  const total = progresso.grupos.length;
  const tudoEmDia = g ? g.cumprido : progresso.cumpridos === total;
  const emAndamento = g ? g.feitas > 0 : progresso.cumpridos > 0;
  const cor = tudoEmDia ? c.primario : emAndamento ? c.aviso : c.perigo;

  return (
    <Pressable
      onPress={aoTocar}
      style={({ pressed }) => [h.resumo, pressed ? { opacity: 0.68 } : null]}
    >
      <View style={[h.resumoIcone, { backgroundColor: `${cor}1A`, borderColor: `${cor}44` }]}>
        <Ionicons name="locate" size={17} color={cor} />
      </View>

      <View style={{ flex: 1 }}>
        <Text style={h.resumoTitulo}>Habitualidade</Text>
        <Text style={h.resumoSub} numberOfLines={1}>
          {g
            ? g.cumprido
              ? `${MINIMO_POR_GRUPO} sessões em dia no período em vigor`
              : `Faltam ${g.faltam} de ${MINIMO_POR_GRUPO} sessões`
            : tudoEmDia
              ? `${total} grupo${total > 1 ? 's' : ''} em dia no período em vigor`
              : `${progresso.cumpridos}/${total} grupos em dia · faltam ${progresso.faltamTotal} sessões`}
        </Text>
        <View style={h.pontos}>
          {g ? (
            <View style={[h.ponto, { backgroundColor: corDoGrupo(g, c).cor }]} />
          ) : (
            progresso.grupos.map((grupo) => (
              <View
                key={grupo.grupo}
                style={[h.ponto, { backgroundColor: corDoGrupo(grupo, c).cor }]}
              />
            ))
          )}
        </View>
      </View>

      {/* A ação fica ao lado do motivo dela: quem vê "faltam 5" registra ali
          mesmo, sem abrir a aba. O resto da linha continua levando para o
          andamento completo. */}
      {aoRegistrar ? (
        <Pressable
          onPress={aoRegistrar}
          accessibilityRole="button"
          accessibilityLabel="Registrar habitualidade"
          hitSlop={8}
          style={({ pressed }) => [h.registrar, pressed ? { opacity: 0.65 } : null]}
        >
          <Ionicons name="add" size={14} color={c.primario} />
          <Text style={h.registrarTexto}>Registrar</Text>
        </Pressable>
      ) : (
        <Ionicons name="chevron-forward" size={17} color={c.textoFraco} />
      )}
    </Pressable>
  );
}

/** Uma sessão registrada, como ela aparece no histórico. */
export function CartaoSessao({
  sessao,
  aoTocar,
}: {
  sessao: Habitualidade;
  aoTocar: () => void;
}) {
  const c = useCores();
  const h = useEstilos(folha);
  const competicao = sessao.tipo === 'COMPETICAO';
  const cor = competicao ? c.latao : c.primario;
  const tipoCurto = TIPO_SESSAO_POR_VALOR[sessao.tipo]?.curto ?? sessao.tipo;

  return (
    <Pressable
      onPress={aoTocar}
      style={({ pressed }) => [h.sessao, pressed ? { opacity: 0.65 } : null]}
    >
      <View style={{ flex: 1, gap: 3 }}>
        <View style={h.sessaoTopo}>
          <Text style={h.sessaoData}>{isoParaBR(sessao.data)}</Text>
          <Etiqueta texto={tipoCurto} cor={cor} fundo={`${cor}1A`} />
        </View>
        <Text style={h.sessaoLocal} numberOfLines={1}>
          {sessao.localNome || 'Local não informado'}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={c.textoFraco} />
    </Pressable>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    linha: {
      borderRadius: raio.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      borderLeftWidth: 2,
      padding: espaco.md,
      marginBottom: espaco.sm,
    },
    linhaTopo: { flexDirection: 'row', alignItems: 'center', gap: 6 },
    grupoNome: { flex: 1, ...tipo.subtitulo, fontSize: 14, color: c.texto },
    contagem: { ...tipo.numero, fontSize: 15, fontVariant: ['tabular-nums'], letterSpacing: 0 },
    extras: { ...tipo.etiqueta, fontSize: 9.5, color: c.textoFraco },

    marcas: { flexDirection: 'row', gap: 3, marginTop: espaco.md },
    marca: {
      flex: 1,
      height: 9,
      borderRadius: 2,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      backgroundColor: c.nome === 'claro' ? c.superficieAlta : c.fundo,
    },

    linhaRodape: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: espaco.sm,
      marginTop: espaco.sm,
    },
    situacao: { flexShrink: 1, fontSize: 11.5, fontWeight: '600' },
    ultima: { ...tipo.legenda, fontSize: 10.5, color: c.textoFraco, fontVariant: ['tabular-nums'] },

    resumo: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.md,
      backgroundColor: c.superficie,
      borderRadius: raio.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      padding: espaco.lg,
      marginTop: espaco.md,
    },
    resumoIcone: {
      width: 36,
      height: 36,
      borderRadius: raio.sm,
      borderWidth: StyleSheet.hairlineWidth,
      alignItems: 'center',
      justifyContent: 'center',
    },
    resumoTitulo: { ...tipo.subtitulo, fontSize: 14.5, color: c.texto },
    resumoSub: { ...tipo.legenda, color: c.textoFraco, marginTop: 3 },
    pontos: { flexDirection: 'row', gap: 4, marginTop: 7 },
    ponto: { width: 16, height: 4, borderRadius: 2 },
    registrar: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 3,
      paddingHorizontal: espaco.sm,
      paddingVertical: 6,
      borderRadius: raio.sm,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: `${c.primario}55`,
      backgroundColor: c.primarioFraco,
    },
    registrarTexto: { fontSize: 11.5, fontWeight: '700', color: c.primario },

    // Lista limpa, igual ao Acervo: data + tipo + local, sem ícones nem armas.
    sessao: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.md,
      backgroundColor: c.superficie,
      borderRadius: raio.lg,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      padding: espaco.md,
      marginBottom: espaco.sm,
    },
    sessaoTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
    sessaoData: {
      flex: 1,
      ...tipo.corpo,
      fontWeight: '700',
      color: c.texto,
      fontVariant: ['tabular-nums'],
    },
    sessaoLocal: { ...tipo.legenda, color: c.textoMedio },
  });
