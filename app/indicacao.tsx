import React, { useCallback, useState } from 'react';
import { ActivityIndicator, Share, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, MONO, useCores, useEstilos, type Paleta } from '@/tema';
import { Botao, Tela } from '@/ui/base';
import { useConta } from '@/conta/ContaContext';
import { obterIndicacao, type ResumoIndicacao } from '@/crescimento/api';
import { registrarEvento } from '@/metricas';

/** Link de convite: leva o código no `ref`, que o app captura no 1º acesso. */
function linkConvite(codigo: string): string {
  return `https://carteiracac.com/app?ref=${encodeURIComponent(codigo)}`;
}

const PASSOS: { icone: keyof typeof Ionicons.glyphMap; texto: string }[] = [
  { icone: 'share-social-outline', texto: 'Compartilhe seu código com outros CACs.' },
  { icone: 'person-add-outline', texto: 'Seu amigo cria a conta usando o código.' },
  { icone: 'document-attach-outline', texto: 'Ele cadastra o primeiro documento (CR, CRAF ou Guia).' },
  { icone: 'gift-outline', texto: 'Você ganha 1 mês de Premium grátis. Sem limite de convites.' },
];

export default function IndicacaoTela() {
  const c = useCores();
  const e = useEstilos(folha);
  const { logado } = useConta();
  const [resumo, setResumo] = useState<ResumoIndicacao | null>(null);
  const [carregando, setCarregando] = useState(true);

  useFocusEffect(
    useCallback(() => {
      let vivo = true;
      (async () => {
        setCarregando(true);
        const r = await obterIndicacao();
        if (!vivo) return;
        setResumo(r);
        setCarregando(false);
      })();
      return () => {
        vivo = false;
      };
    }, [])
  );

  const compartilhar = async () => {
    if (!resumo) return;
    void registrarEvento('indicacao_compartilhou', { meta: { codigo: resumo.codigo } });
    try {
      await Share.share({
        message:
          `Organize sua vida de CAC com o Carteira CAC 🎯\n\n` +
          `Use meu código ${resumo.codigo} ao criar sua conta — quando você cadastrar seu ` +
          `primeiro documento, nós dois saímos ganhando.\n\n${linkConvite(resumo.codigo)}`,
      });
    } catch {
      /* usuário cancelou o share */
    }
  };

  return (
    <Tela voltar tituloCabecalho="Indique e ganhe" estilo={e.conteudo}>
      {carregando ? (
        <ActivityIndicator color={c.primario} style={{ marginTop: espaco.xxl }} />
      ) : !logado || !resumo ? (
        <View style={{ alignItems: 'center', marginTop: espaco.xl }}>
          <View style={e.coroa}>
            <Ionicons name="gift" size={30} color={c.primario} />
          </View>
          <Text style={e.titulo}>Indique e ganhe{'\n'}1 mês de Premium</Text>
          <Text style={e.sub}>Crie sua conta grátis para pegar o seu código de indicação.</Text>
          <Botao
            titulo="Criar conta grátis"
            icone="person-add-outline"
            aoTocar={() => router.push('/conta/cadastrar')}
            estilo={{ alignSelf: 'stretch', marginTop: espaco.xl }}
          />
        </View>
      ) : (
        <>
          <View style={e.coroa}>
            <Ionicons name="gift" size={30} color={c.primario} />
          </View>
          <Text style={e.titulo}>Indique e ganhe{'\n'}1 mês de Premium</Text>
          <Text style={e.sub}>
            A cada amigo que criar conta e cadastrar o primeiro documento, você ganha um mês de
            Premium. Sem limite.
          </Text>

          <View style={e.codigoCartao}>
            <Text style={e.codigoRotulo}>SEU CÓDIGO</Text>
            <Text style={e.codigo}>{resumo.codigo}</Text>
          </View>

          <View style={e.numeros}>
            <View style={e.numeroBloco}>
              <Text style={e.numero}>{resumo.convidados}</Text>
              <Text style={e.numeroRotulo}>convidados</Text>
            </View>
            <View style={e.numeroDivisor} />
            <View style={e.numeroBloco}>
              <Text style={e.numero}>{resumo.creditados}</Text>
              <Text style={e.numeroRotulo}>meses ganhos</Text>
            </View>
          </View>

          <Botao
            titulo="Compartilhar meu código"
            icone="share-social-outline"
            aoTocar={() => void compartilhar()}
            estilo={{ alignSelf: 'stretch', marginTop: espaco.lg }}
          />

          <View style={e.passos}>
            <Text style={e.passosTitulo}>Como funciona</Text>
            {PASSOS.map((p, i) => (
              <View key={p.texto} style={e.passo}>
                <View style={e.passoNum}>
                  <Text style={e.passoNumTexto}>{i + 1}</Text>
                </View>
                <Text style={e.passoTexto}>{p.texto}</Text>
              </View>
            ))}
          </View>
        </>
      )}
    </Tela>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    conteudo: { paddingHorizontal: espaco.lg, paddingBottom: espaco.xl },
    coroa: {
      alignSelf: 'center',
      width: 64,
      height: 64,
      borderRadius: 32,
      backgroundColor: c.primarioFraco,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: espaco.lg,
    },
    titulo: { ...tipo.telaTitulo, fontSize: 23, color: c.texto, textAlign: 'center', marginTop: espaco.md },
    sub: {
      ...tipo.corpo,
      color: c.textoMedio,
      textAlign: 'center',
      marginTop: espaco.sm,
      lineHeight: 21,
      alignSelf: 'center',
      maxWidth: 330,
    },
    codigoCartao: {
      alignItems: 'center',
      backgroundColor: c.primarioFraco,
      borderWidth: 1,
      borderColor: `${c.primario}66`,
      borderRadius: raio.lg,
      paddingVertical: espaco.lg,
      marginTop: espaco.xl,
    },
    codigoRotulo: { ...tipo.etiqueta, color: c.primario, letterSpacing: 1.6 },
    codigo: { fontFamily: MONO, fontSize: 30, fontWeight: '800', color: c.texto, letterSpacing: 3, marginTop: 4 },
    numeros: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: espaco.lg,
      gap: espaco.xl,
    },
    numeroBloco: { alignItems: 'center', minWidth: 90 },
    numero: { ...tipo.numero, fontSize: 28, color: c.texto },
    numeroRotulo: { ...tipo.legenda, color: c.textoMedio, marginTop: 2 },
    numeroDivisor: { width: StyleSheet.hairlineWidth, height: 34, backgroundColor: c.borda },
    passos: {
      marginTop: espaco.xl,
      gap: espaco.md,
      backgroundColor: c.superficie,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      borderRadius: raio.lg,
      padding: espaco.lg,
    },
    passosTitulo: { ...tipo.etiqueta, color: c.texto, marginBottom: espaco.xs },
    passo: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
    passoNum: {
      width: 24,
      height: 24,
      borderRadius: 12,
      backgroundColor: c.primarioFraco,
      alignItems: 'center',
      justifyContent: 'center',
    },
    passoNumTexto: { ...tipo.legenda, color: c.primario, fontWeight: '800' },
    passoTexto: { flex: 1, ...tipo.corpo, color: c.texto },
  });
