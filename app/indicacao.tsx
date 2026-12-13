import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, Linking, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, MONO, useCores, useEstilos, type Paleta } from '@/tema';
import { Botao, Tela } from '@/ui/base';
import { useConta } from '@/conta/ContaContext';
import { obterIndicacao, type ResumoIndicacao } from '@/crescimento/api';
import { CHAVES, gravarConfig, lerConfig } from '@/db/config';
import { registrarEvento } from '@/metricas';

/** Quantos convidados fecham a missão principal (meta "social"). */
const META_AMIGOS = 5;

/** Link de convite: leva o código no `ref`, que o app captura no 1º acesso. */
function linkConvite(codigo: string): string {
  return `https://carteiracac.com/app?ref=${encodeURIComponent(codigo)}`;
}

/** Mensagem de convite (compartilhada no share nativo e no WhatsApp). */
function mensagemConvite(codigo: string): string {
  return (
    `Organize sua vida de CAC com o Carteira CAC 🎯\n\n` +
    `Use meu código ${codigo} ao criar sua conta — quando você cadastrar seu ` +
    `primeiro documento, eu ganho 1 mês de Premium e você fica com seu acervo organizado.\n\n` +
    `${linkConvite(codigo)}`
  );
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
  const [whatsFeito, setWhatsFeito] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let vivo = true;
      (async () => {
        setCarregando(true);
        const [r, w] = await Promise.all([obterIndicacao(), lerConfig(CHAVES.indicacaoMissaoWhats)]);
        if (!vivo) return;
        setResumo(r);
        setWhatsFeito(w === '1');
        setCarregando(false);
      })();
      return () => {
        vivo = false;
      };
    }, [])
  );

  // Entrada: fade + leve subida quando o conteúdo carrega.
  const anim = useRef(new Animated.Value(0)).current;
  // Pulso contínuo e sutil no ícone do presente — dá "vida" sem distrair.
  const pulso = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (carregando) return;
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 420,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
    const laco = Animated.loop(
      Animated.sequence([
        Animated.timing(pulso, { toValue: 1, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulso, { toValue: 0, duration: 1100, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ])
    );
    laco.start();
    return () => laco.stop();
  }, [carregando, anim, pulso]);

  const entrada = {
    opacity: anim,
    transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
  };
  const escalaPulso = { transform: [{ scale: pulso.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] }) }] };

  const compartilhar = async () => {
    if (!resumo) return;
    void registrarEvento('indicacao_compartilhou', { meta: { codigo: resumo.codigo } });
    try {
      await Share.share({ message: mensagemConvite(resumo.codigo) });
    } catch {
      /* usuário cancelou o share */
    }
  };

  const compartilharWhats = async () => {
    if (!resumo) return;
    void registrarEvento('indicacao_compartilhou', { meta: { codigo: resumo.codigo, canal: 'whatsapp' } });
    const url = `https://wa.me/?text=${encodeURIComponent(mensagemConvite(resumo.codigo))}`;
    try {
      await Linking.openURL(url);
    } catch {
      await Share.share({ message: mensagemConvite(resumo.codigo) }).catch(() => {});
    }
    setWhatsFeito(true);
    await gravarConfig(CHAVES.indicacaoMissaoWhats, '1').catch(() => {});
  };

  return (
    <Tela voltar tituloCabecalho="Indique e ganhe" estilo={e.conteudo}>
      {carregando ? (
        <ActivityIndicator color={c.primario} style={{ marginTop: espaco.xxl }} />
      ) : !logado || !resumo ? (
        <View style={{ alignItems: 'center', marginTop: espaco.xl }}>
          <View style={e.coroa}>
            <Ionicons name="gift" size={34} color={c.primario} />
          </View>
          <Text style={e.titulo}>Ganhe Premium grátis{'\n'}indicando amigos</Text>
          <Text style={e.sub}>Crie sua conta grátis para pegar o seu código de indicação.</Text>
          <Botao
            titulo="Criar conta grátis"
            icone="person-add-outline"
            aoTocar={() => router.push('/conta/cadastrar')}
            estilo={{ alignSelf: 'stretch', marginTop: espaco.xl }}
          />
        </View>
      ) : (
        <Animated.View style={entrada}>
          <Animated.View style={[e.coroa, escalaPulso]}>
            <Ionicons name="gift" size={34} color={c.primario} />
          </Animated.View>
          <Text style={e.titulo}>Ganhe Premium grátis{'\n'}indicando amigos</Text>
          <Text style={e.sub}>
            Cada amigo que entrar com o seu código e cadastrar o primeiro documento vale{' '}
            <Text style={e.subForte}>+1 mês de Premium</Text> para você. Sem limite de convites.
          </Text>

          <Pressable style={e.codigoCartao} onPress={() => void compartilhar()} accessibilityRole="button">
            <Text style={e.codigoRotulo}>SEU CÓDIGO</Text>
            <Text style={e.codigo}>{resumo.codigo}</Text>
            <View style={e.codigoAcao}>
              <Ionicons name="share-social-outline" size={14} color={c.primario} />
              <Text style={e.codigoAcaoTexto}>Toque para compartilhar</Text>
            </View>
          </Pressable>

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

          {/* Missões — instruem o usuário a divulgar e puxam o crescimento. */}
          <Text style={e.secaoTitulo}>Suas missões</Text>
          <View style={e.missoes}>
            <Missao
              e={e}
              c={c}
              icone="people-outline"
              titulo={`Convide ${META_AMIGOS} amigos`}
              sub={`${Math.min(resumo.convidados, META_AMIGOS)}/${META_AMIGOS} já entraram com seu código`}
              feito={resumo.convidados >= META_AMIGOS}
              progresso={Math.min(resumo.convidados, META_AMIGOS) / META_AMIGOS}
              aoTocar={() => void compartilhar()}
            />
            <Missao
              e={e}
              c={c}
              icone="logo-whatsapp"
              titulo="Compartilhe num grupo de WhatsApp"
              sub="Grupos de clube, estande e amigos CAC são o melhor lugar"
              feito={whatsFeito}
              aoTocar={() => void compartilharWhats()}
            />
          </View>

          <View style={e.passos}>
            <Text style={e.secaoTitulo}>Como funciona</Text>
            {PASSOS.map((p, i) => (
              <View key={p.texto} style={e.passo}>
                <View style={e.passoNum}>
                  <Text style={e.passoNumTexto}>{i + 1}</Text>
                </View>
                <Text style={e.passoTexto}>{p.texto}</Text>
              </View>
            ))}
          </View>
        </Animated.View>
      )}
    </Tela>
  );
}

/** Linha de missão: círculo de status (check quando feito), texto e progresso. */
function Missao({
  e,
  c,
  icone,
  titulo,
  sub,
  feito,
  progresso,
  aoTocar,
}: {
  e: ReturnType<typeof useEstilos<ReturnType<typeof folha>>>;
  c: ReturnType<typeof useCores>;
  icone: keyof typeof Ionicons.glyphMap;
  titulo: string;
  sub: string;
  feito: boolean;
  progresso?: number;
  aoTocar: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={aoTocar}
      style={({ pressed }) => [e.missao, pressed && { opacity: 0.7 }]}
    >
      <View style={[e.missaoCheck, feito && e.missaoCheckFeito]}>
        <Ionicons name={feito ? 'checkmark' : icone} size={16} color={feito ? c.sobrePrimario : c.primario} />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[e.missaoTitulo, feito && e.missaoTituloFeito]}>{titulo}</Text>
        <Text style={e.missaoSub}>{sub}</Text>
        {progresso != null ? (
          <View style={e.barra}>
            <View style={[e.barraFill, { width: `${Math.round(progresso * 100)}%` }]} />
          </View>
        ) : null}
      </View>
      {!feito ? <Ionicons name="chevron-forward" size={18} color={c.textoFraco} /> : null}
    </Pressable>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    conteudo: { paddingHorizontal: espaco.lg, paddingBottom: espaco.xl },
    coroa: {
      alignSelf: 'center',
      width: 72,
      height: 72,
      borderRadius: 36,
      backgroundColor: c.primarioFraco,
      borderWidth: 1,
      borderColor: `${c.primario}55`,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: espaco.lg,
    },
    titulo: { ...tipo.telaTitulo, fontSize: 24, color: c.texto, textAlign: 'center', marginTop: espaco.md },
    sub: {
      ...tipo.corpo,
      color: c.textoMedio,
      textAlign: 'center',
      marginTop: espaco.sm,
      lineHeight: 21,
      alignSelf: 'center',
      maxWidth: 340,
    },
    subForte: { color: c.primario, fontWeight: '800' },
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
    codigo: { fontFamily: MONO, fontSize: 32, fontWeight: '800', color: c.texto, letterSpacing: 3, marginTop: 4 },
    codigoAcao: { flexDirection: 'row', alignItems: 'center', gap: 5, marginTop: espaco.sm },
    codigoAcaoTexto: { ...tipo.legenda, color: c.primario, fontWeight: '600' },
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
    secaoTitulo: { ...tipo.etiqueta, color: c.texto, marginTop: espaco.xl, marginBottom: espaco.sm },
    missoes: { gap: espaco.sm },
    missao: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.md,
      backgroundColor: c.superficie,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      borderRadius: raio.lg,
      padding: espaco.md,
    },
    missaoCheck: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: c.primarioFraco,
      alignItems: 'center',
      justifyContent: 'center',
    },
    missaoCheckFeito: { backgroundColor: c.primario },
    missaoTitulo: { ...tipo.subtitulo, color: c.texto },
    missaoTituloFeito: { textDecorationLine: 'line-through', color: c.textoMedio },
    missaoSub: { ...tipo.legenda, color: c.textoMedio, marginTop: 1 },
    barra: { height: 5, borderRadius: 3, backgroundColor: c.borda, marginTop: espaco.sm, overflow: 'hidden' },
    barraFill: { height: 5, borderRadius: 3, backgroundColor: c.primario },
    passos: {
      marginTop: espaco.xs,
      gap: espaco.md,
      backgroundColor: c.superficie,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      borderRadius: raio.lg,
      padding: espaco.lg,
    },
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
