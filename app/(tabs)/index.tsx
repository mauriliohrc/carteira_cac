import React, { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { useApp } from '@/estado/AppContext';
import { Botao, Secao, Tela, Vazio } from '@/ui/base';
import { CartaoDocumento } from '@/ui/cartoes';
import { CartaoConta } from '@/conta/CartaoConta';
import { BannerAtualizacao } from '@/ui/BannerAtualizacao';
import { AcoesCabecalho } from '@/ui/AcoesCabecalho';
import { SecaoNoticiasPainel } from '@/noticias/SecaoNoticiasPainel';
import { SecaoCompeticoesPainel } from '@/competicoes/SecaoCompeticoesPainel';
import { SecaoProvasPainel } from '@/provas/SecaoProvasPainel';
import { ResumoHabitualidade } from '@/ui/habitualidade';
import { obterFiliacao, filiacaoVigente } from '@/db/filiacoes';
import { obterIndicacao, type ResumoIndicacao } from '@/crescimento/api';
import { CHAVES, lerConfig } from '@/db/config';
import type { Filiacao } from '@/domain/tipos';

export default function Painel() {
  const c = useCores();
  const p = useEstilos(folha);
  const { armas, documentos, pendencias, premium, progressoHabitualidade, sincronizarAgora } =
    useApp();

  // Filiado vigente mas sem documento → empurra para completar (legados cortesia).
  const [filiacao, setFiliacao] = useState<Filiacao | null>(null);
  useFocusEffect(
    useCallback(() => {
      obterFiliacao().then(setFiliacao).catch(() => {});
    }, [])
  );
  const ehFiliado = !!(filiacao && filiacaoVigente(filiacao));
  const filiacaoPendenteDoc = ehFiliado && !filiacao!.documentacaoCompleta;

  const semNada = armas.length === 0 && documentos.length === 0;

  // Bônus de Premium (ex.: indicação) que VENCEU: oferece renovar. `fim` no
  // passado + sem bônus ativo + sem Premium = acabou o mês de presente.
  const [bonusVenceu, setBonusVenceu] = useState(false);
  useFocusEffect(
    useCallback(() => {
      (async () => {
        const [fim, ativo] = await Promise.all([
          lerConfig(CHAVES.premiumBonusFim),
          lerConfig(CHAVES.premiumBonus),
        ]);
        setBonusVenceu(
          !!fim && ativo !== '1' && !premium && new Date(fim).getTime() < Date.now()
        );
      })().catch(() => {});
    }, [premium])
  );

  // Progresso da indicação, para o card do painel mostrar momentum (prova social
  // de que o programa funciona) em vez de uma chamada genérica. Só busca para
  // quem já tem acervo — é quando o card aparece. Falha (anônimo/offline) → null.
  const [indicacao, setIndicacao] = useState<ResumoIndicacao | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (semNada) return;
      obterIndicacao().then(setIndicacao).catch(() => {});
    }, [semNada])
  );

  return (
    <Tela sobBarra aoAtualizar={sincronizarAgora} acao={<AcoesCabecalho />}>
      <BannerAtualizacao />

      <CartaoConta />

      {/* Primeiro acesso: antes de tudo, o empurrão para começar o acervo — mais
          importante que habitualidade/notícias para quem ainda não tem arma. */}
      {semNada ? (
        <Vazio
          icone="shield-checkmark-outline"
          titulo="Sua carteira começa aqui"
          descricao="Cadastre uma arma, anexe o CRAF e o app passa a te avisar todo dia no último mês antes do vencimento."
          acao={
            <Botao
              titulo="Cadastrar primeira arma"
              icone="add"
              aoTocar={() => router.push('/arma/editar')}
            />
          }
        />
      ) : null}

      {/* Filiação ativa pendente de documento: um toque leva para completar. */}
      {filiacaoPendenteDoc ? (
        <Pressable style={p.filiacaoBanner} onPress={() => router.push('/filiacao/dados')}>
          <View style={p.filiacaoIcone}>
            <Ionicons name="ribbon" size={18} color={c.latao} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={p.filiacaoTitulo}>Complete sua filiação</Text>
            <Text style={p.filiacaoSub}>
              Você é filiado à liga. Envie seu documento de identificação para concluir.
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={c.textoFraco} />
        </Pressable>
      ) : null}

      {/* Habitualidade — só para quem tem acervo de atirador (o único que exige)
          E já cadastrou algum documento. Sem documento ainda, o Painel foca no
          "comece aqui" e não polui com habitualidade/notícias. */}
      {progressoHabitualidade.exigido && documentos.length > 0 ? (
        <ResumoHabitualidade
          progresso={progressoHabitualidade}
          aoTocar={() =>
            router.push({ pathname: '/(tabs)/acervo', params: { aba: 'habitualidade' } })
          }
          aoRegistrar={() => router.push('/habitualidade/editar')}
        />
      ) : null}

      {/* Convite à Liga — só para quem ainda não é filiado E já tem algum acervo
          (engajamento primeiro: não empurramos a liga para quem acabou de chegar
          e ainda nem começou o acervo). Leva ao onboarding de filiação. */}
      {!ehFiliado && !semNada ? (
        <Pressable style={p.liga} onPress={() => router.push('/filiacao')}>
          <View style={p.ligaIcone}>
            <Ionicons name="ribbon" size={22} color={c.latao} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={p.ligaSelo}>LIGA ESPORTIVA</Text>
            <Text style={p.ligaTitulo}>Faça parte da liga</Text>
            <Text style={p.ligaSub}>
              Vínculo anual com validade na PF, provas nacionais, assessoria jurídica e Premium.
            </Text>
          </View>
          <Ionicons name="arrow-forward-circle" size={26} color={c.latao} />
        </Pressable>
      ) : null}

      {/* Bônus de Premium acabou: convida a renovar (assinar/filiar). */}
      {bonusVenceu ? (
        <Pressable style={p.bonus} onPress={() => router.push('/premium')}>
          <View style={p.bonusIcone}>
            <Ionicons name="hourglass-outline" size={20} color={c.latao} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={p.bonusTitulo}>Seu mês de Premium acabou</Text>
            <Text style={p.bonusSub}>
              Continue com backup, acervo ilimitado e tudo liberado — assine ou filie-se à liga.
            </Text>
          </View>
          <Ionicons name="arrow-forward-circle" size={24} color={c.latao} />
        </Pressable>
      ) : null}

      {/* Indicação — pós-aha: só depois que a pessoa já tem acervo (teve valor). */}
      {!semNada ? (
        <Pressable style={p.indicacao} onPress={() => router.push('/indicacao' as never)}>
          <View style={p.indicacaoIcone}>
            <Ionicons name="gift" size={20} color={c.primario} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={p.indicacaoTitulo}>Indique e ganhe 1 mês de Premium</Text>
            <Text style={p.indicacaoSub}>
              {indicacao && indicacao.convidados > 0
                ? `${indicacao.convidados} convidado${indicacao.convidados > 1 ? 's' : ''} · ${indicacao.creditados} ${indicacao.creditados === 1 ? 'mês ganho' : 'meses ganhos'} — convide mais.`
                : 'Convide outros CACs: quando cadastrarem o primeiro documento, você ganha.'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={c.textoFraco} />
        </Pressable>
      ) : null}

      {/* Precisa de atenção — documentos vencidos/vencendo. Some quando não há nada. */}
      {pendencias.length ? (
        <Secao titulo="Precisa de atenção">
          {pendencias.slice(0, 5).map((doc) => (
            <CartaoDocumento
              key={doc.id}
              documento={doc}
              aoTocar={() => router.push({ pathname: '/documento/[id]', params: { id: doc.id } })}
            />
          ))}
        </Secao>
      ) : null}

      <SecaoProvasPainel />

      <SecaoCompeticoesPainel />

      {/* Notícias: escondidas enquanto não há documento (foco no "comece aqui"). */}
      {documentos.length > 0 ? <SecaoNoticiasPainel /> : null}
    </Tela>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    selo: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 4,
      backgroundColor: c.lataoFraco,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: `${c.latao}88`,
      paddingHorizontal: espaco.sm,
      paddingVertical: 5,
      borderRadius: raio.sm,
    },
    seloTexto: { ...tipo.etiqueta, fontSize: 9, color: c.latao },
    verTudo: { fontSize: 12.5, fontWeight: '600', color: c.primario },
    filiacaoBanner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.md,
      marginTop: espaco.md,
      padding: espaco.lg,
      borderRadius: raio.md,
      backgroundColor: c.lataoFraco,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: `${c.latao}88`,
    },
    filiacaoIcone: {
      width: 34,
      height: 34,
      borderRadius: raio.sm,
      backgroundColor: `${c.latao}22`,
      alignItems: 'center',
      justifyContent: 'center',
    },
    filiacaoTitulo: { ...tipo.subtitulo, color: c.texto },
    filiacaoSub: { ...tipo.corpoPequeno, color: c.textoMedio, marginTop: 2 },
    liga: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.md,
      marginTop: espaco.md,
      padding: espaco.lg,
      borderRadius: raio.md,
      backgroundColor: c.lataoFraco,
      borderWidth: 1,
      borderColor: `${c.latao}88`,
    },
    ligaIcone: {
      width: 40,
      height: 40,
      borderRadius: raio.sm,
      backgroundColor: `${c.latao}22`,
      alignItems: 'center',
      justifyContent: 'center',
    },
    ligaSelo: { ...tipo.etiqueta, fontSize: 9, color: c.latao, marginBottom: 2 },
    ligaTitulo: { ...tipo.subtitulo, color: c.texto },
    ligaSub: { ...tipo.corpoPequeno, color: c.textoMedio, marginTop: 2 },

    bonus: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.md,
      marginTop: espaco.md,
      padding: espaco.lg,
      borderRadius: raio.md,
      backgroundColor: c.lataoFraco,
      borderWidth: 1,
      borderColor: `${c.latao}88`,
    },
    bonusIcone: {
      width: 40,
      height: 40,
      borderRadius: raio.sm,
      backgroundColor: `${c.latao}22`,
      alignItems: 'center',
      justifyContent: 'center',
    },
    bonusTitulo: { ...tipo.subtitulo, color: c.texto },
    bonusSub: { ...tipo.corpoPequeno, color: c.textoMedio, marginTop: 2 },

    indicacao: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.md,
      marginTop: espaco.md,
      padding: espaco.lg,
      borderRadius: raio.md,
      backgroundColor: c.primarioFraco,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: `${c.primario}66`,
    },
    indicacaoIcone: {
      width: 40,
      height: 40,
      borderRadius: raio.sm,
      backgroundColor: `${c.primario}22`,
      alignItems: 'center',
      justifyContent: 'center',
    },
    indicacaoTitulo: { ...tipo.subtitulo, color: c.texto },
    indicacaoSub: { ...tipo.corpoPequeno, color: c.textoMedio, marginTop: 2 },
  });
