import React, { useMemo, useRef, useState, useEffect } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { Botao, Tela } from '@/ui/base';
import { SERVICO_TORNAR_CAC } from '@/despachante/api';
import { registrarEvento } from '@/metricas';

/**
 * Checklist GRATUITO "Quero ser CAC". Isca de topo de funil: a pessoa confere, em
 * segundos, se cumpre os REQUISITOS BÁSICOS (não documentos) e, ao final, é
 * convidada ao serviço de despachante que conduz o registro. Zero backend — é um
 * guia de autoavaliação, não um cadastro.
 *
 * Todas as perguntas são enquadradas de forma que "Sim" seja a resposta boa —
 * assim a barra verde enche conforme a pessoa avança, e o caminho desejado fica
 * sempre em destaque.
 */
interface Requisito {
  chave: string;
  titulo: string;
  /** true = reprovar aqui é impeditivo sério (idade, antecedentes). */
  critico?: boolean;
}

const REQUISITOS: Requisito[] = [
  { chave: 'idade', titulo: 'Você tem 25 anos ou mais?', critico: true },
  { chave: 'renda', titulo: 'Tem ocupação ou renda lícita?' },
  { chave: 'antecedentes', titulo: 'Está sem antecedentes criminais?', critico: true },
  { chave: 'residencia', titulo: 'Tem residência fixa comprovável?' },
  { chave: 'guarda', titulo: 'Pode guardar as armas em local seguro?' },
];

type Resposta = 'sim' | 'nao';

export default function ChecklistCac() {
  const c = useCores();
  const e = useEstilos(folha);
  const [respostas, setRespostas] = useState<Record<string, Resposta>>({});

  useEffect(() => {
    void registrarEvento('onb_passo_entrou', { passo: 'qualificacao', meta: { tela: 'checklist' } });
  }, []);

  const respondidas = Object.keys(respostas).length;
  const completo = respondidas === REQUISITOS.length;
  const reprovados = REQUISITOS.filter((r) => respostas[r.chave] === 'nao');
  const temImpeditivo = reprovados.some((r) => r.critico);
  const apto = completo && reprovados.length === 0;

  // Verdito entra com fade quando a pessoa termina de responder.
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (completo) {
      anim.setValue(0);
      Animated.timing(anim, {
        toValue: 1,
        duration: 420,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }
  }, [completo, anim]);

  // Passou na verificação → volta para a tela de AQUISIÇÃO do serviço, agora
  // pronta para contratar (verificado=1 troca o botão para "Contratar").
  const irParaAquisicao = () => {
    void registrarEvento('onb_tornar_cac', { meta: { origem: 'checklist' } });
    router.replace({
      pathname: '/despachante/servico',
      params: { tipo: SERVICO_TORNAR_CAC, verificado: '1' },
    });
  };

  const verdito = useMemo(() => {
    if (!completo) return null;
    if (apto)
      return {
        icone: 'checkmark-circle' as const,
        cor: c.primario,
        titulo: 'Tudo indica que você pode ser CAC!',
        texto:
          'Você cumpre os requisitos básicos. O próximo passo é reunir os documentos e protocolar no Exército — e disso a gente cuida pra você.',
      };
    if (temImpeditivo)
      return {
        icone: 'alert-circle' as const,
        cor: c.aviso,
        titulo: 'Alguns pontos pedem atenção',
        texto:
          'Idade mínima e idoneidade (sem antecedentes/processos) são exigências da lei. Vale conversar com nosso despachante para avaliar o seu caso antes de seguir.',
      };
    return {
      icone: 'construct' as const,
      cor: c.primario,
      titulo: 'Dá pra chegar lá!',
      texto:
        'Os pontos que faltam são requisitos que você pode organizar (renda, comprovante de endereço, guarda segura). Nosso despachante te orienta exatamente no que resolver.',
    };
  }, [apto, completo, temImpeditivo, c]);

  return (
    <Tela voltar tituloCabecalho="Quero ser CAC" estilo={e.conteudo}>
      <View style={e.coroa}>
        <Ionicons name="medal-outline" size={28} color={c.primario} />
      </View>
      <Text style={e.titulo}>Será que você{'\n'}pode ser CAC?</Text>
      <Text style={e.sub}>
        Responda 5 perguntas rápidas e descubra, sem compromisso, se você cumpre os requisitos
        básicos de Atirador, Caçador ou Colecionador.
      </Text>

      <View style={e.barra}>
        <View style={[e.barraTrilho, { backgroundColor: c.borda }]}>
          <View
            style={[
              e.barraProgresso,
              { backgroundColor: c.primario, width: `${(respondidas / REQUISITOS.length) * 100}%` },
            ]}
          />
        </View>
        <Text style={e.barraTexto}>
          {respondidas} de {REQUISITOS.length}
        </Text>
      </View>

      {REQUISITOS.map((r) => {
        const v = respostas[r.chave];
        return (
          <View key={r.chave} style={e.item}>
            <Text style={e.itemTitulo}>{r.titulo}</Text>
            <View style={e.opcoes}>
              <Opcao
                rotulo="Sim"
                ativo={v === 'sim'}
                bom
                aoTocar={() => setRespostas((s) => ({ ...s, [r.chave]: 'sim' }))}
                c={c}
                e={e}
              />
              <Opcao
                rotulo="Não"
                ativo={v === 'nao'}
                aoTocar={() => setRespostas((s) => ({ ...s, [r.chave]: 'nao' }))}
                c={c}
                e={e}
              />
            </View>
          </View>
        );
      })}

      {verdito ? (
        <Animated.View
          style={[
            e.verdito,
            { borderColor: `${verdito.cor}66` },
            {
              opacity: anim,
              transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }],
            },
          ]}
        >
          <View style={e.verditoTopo}>
            <Ionicons name={verdito.icone} size={22} color={verdito.cor} />
            <Text style={e.verditoTitulo}>{verdito.titulo}</Text>
          </View>
          <Text style={e.verditoTexto}>{verdito.texto}</Text>
          {temImpeditivo ? (
            // Impeditivo sério (idade / antecedentes): não empurra o serviço.
            <Botao
              titulo="Entendi"
              variante="secundario"
              aoTocar={() => router.back()}
              estilo={{ alignSelf: 'stretch', marginTop: espaco.md }}
            />
          ) : (
            // A pessoa ESCOLHE: seguir para o serviço, ou sair sem compromisso.
            <>
              <Botao
                titulo="Quero me tornar um CAC"
                icone="arrow-forward"
                aoTocar={irParaAquisicao}
                estilo={{ alignSelf: 'stretch', marginTop: espaco.md }}
              />
              <Pressable onPress={() => router.back()} hitSlop={8} style={e.sair}>
                <Text style={e.sairTexto}>Agora não</Text>
              </Pressable>
            </>
          )}
          <Text style={e.verditoNota}>
            Este checklist é uma orientação. A decisão final cabe ao Exército e à Polícia Federal,
            conforme a lei vigente.
          </Text>
        </Animated.View>
      ) : null}
    </Tela>
  );
}

function Opcao({
  rotulo,
  ativo,
  bom,
  aoTocar,
  c,
  e,
}: {
  rotulo: string;
  ativo: boolean;
  bom?: boolean;
  aoTocar: () => void;
  c: ReturnType<typeof useCores>;
  e: ReturnType<typeof useEstilos<ReturnType<typeof folha>>>;
}) {
  const corAtiva = bom ? c.primario : c.bordaForte;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: ativo }}
      onPress={aoTocar}
      style={({ pressed }) => [
        e.opcao,
        ativo ? { backgroundColor: bom ? c.primarioFraco : c.superficieAlta, borderColor: corAtiva } : null,
        pressed ? { opacity: 0.7 } : null,
      ]}
    >
      {ativo ? (
        <Ionicons name={bom ? 'checkmark' : 'close'} size={15} color={bom ? c.primario : c.textoMedio} />
      ) : null}
      <Text style={[e.opcaoTexto, ativo ? { color: bom ? c.primario : c.texto, fontWeight: '800' } : null]}>
        {rotulo}
      </Text>
    </Pressable>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    conteudo: { paddingHorizontal: espaco.lg, paddingBottom: espaco.xl },
    coroa: {
      alignSelf: 'center',
      width: 60,
      height: 60,
      borderRadius: 30,
      backgroundColor: c.primarioFraco,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: espaco.md,
    },
    titulo: { ...tipo.telaTitulo, color: c.texto, textAlign: 'center', marginTop: espaco.md },
    sub: {
      ...tipo.corpo,
      color: c.textoMedio,
      textAlign: 'center',
      marginTop: espaco.sm,
      lineHeight: 21,
      alignSelf: 'center',
      maxWidth: 340,
    },
    barra: { flexDirection: 'row', alignItems: 'center', gap: espaco.md, marginTop: espaco.xl },
    barraTrilho: { flex: 1, height: 6, borderRadius: raio.pill, overflow: 'hidden' },
    barraProgresso: { height: 6, borderRadius: raio.pill },
    barraTexto: { ...tipo.legenda, color: c.textoMedio, fontWeight: '700' },
    item: {
      marginTop: espaco.lg,
      paddingTop: espaco.lg,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: c.borda,
    },
    itemTitulo: { ...tipo.subtitulo, color: c.texto },
    opcoes: { flexDirection: 'row', gap: espaco.sm, marginTop: espaco.md },
    opcao: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 5,
      paddingVertical: espaco.md,
      borderRadius: raio.md,
      borderWidth: 1,
      borderColor: c.borda,
    },
    opcaoTexto: { ...tipo.subtitulo, color: c.textoMedio },
    verdito: {
      marginTop: espaco.xl,
      padding: espaco.lg,
      borderRadius: raio.lg,
      borderWidth: 1,
      backgroundColor: c.superficie,
    },
    verditoTopo: { flexDirection: 'row', alignItems: 'center', gap: espaco.sm },
    verditoTitulo: { ...tipo.titulo, fontSize: 17, color: c.texto, flex: 1 },
    verditoTexto: { ...tipo.corpo, color: c.textoMedio, marginTop: espaco.sm, lineHeight: 21 },
    verditoNota: { ...tipo.legenda, color: c.textoFraco, marginTop: espaco.md, textAlign: 'center', lineHeight: 15 },
    sair: { alignItems: 'center', paddingVertical: espaco.sm, marginTop: espaco.xs },
    sairTexto: { ...tipo.subtitulo, color: c.textoFraco },
  });
