import React, { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Animated, Easing, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { Botao, Tela } from '@/ui/base';
import { ProvasSociais } from '@/ui/ProvasSociais';
import { useConta } from '@/conta/ContaContext';
import { resgatarPresente, type PresenteDesconto } from '@/crescimento/api';
import { registrarEvento } from '@/metricas';

/**
 * Tela do "presente" do ciclo de reengajamento (push do 2º dia): resgata um
 * desconto REAL de 10% em qualquer serviço de despachante. Se o usuário ainda
 * não tem conta, o presente fica guardado — primeiro ele cria a conta grátis.
 */
export default function PresenteTela() {
  const c = useCores();
  const e = useEstilos(folha);
  const { logado } = useConta();

  const [carregando, setCarregando] = useState(logado);
  const [desconto, setDesconto] = useState<PresenteDesconto | null>(null);

  useEffect(() => {
    let vivo = true;
    (async () => {
      if (!logado) {
        setCarregando(false);
        return;
      }
      const d = await resgatarPresente();
      if (!vivo) return;
      setDesconto(d);
      setCarregando(false);
      if (d) void registrarEvento('presente_resgatado', { meta: { percentual: d.percentual } });
    })();
    return () => {
      vivo = false;
    };
  }, [logado]);

  // Entrada do cartão do presente: um "desembrulhar" suave (escala + fade).
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!carregando) {
      anim.setValue(0);
      Animated.timing(anim, {
        toValue: 1,
        duration: 480,
        easing: Easing.out(Easing.back(1.4)),
        useNativeDriver: true,
      }).start();
    }
  }, [carregando, anim]);

  return (
    <Tela voltar tituloCabecalho="Seu presente" estilo={e.conteudo}>
      {carregando ? (
        <ActivityIndicator color={c.primario} style={{ marginTop: espaco.xxl }} />
      ) : (
        <Animated.View
          style={{
            opacity: anim,
            transform: [{ scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] }) }],
          }}
        >
          <View style={e.coroa}>
            <Ionicons name="gift" size={34} color={c.primario} />
          </View>

          {logado && desconto ? (
            <>
              <Text style={e.selo}>UM PRESENTE PARA VOCÊ</Text>
              <Text style={e.percentual}>{desconto.percentual}% OFF</Text>
              <Text style={e.titulo}>em qualquer serviço{'\n'}de despachante</Text>
              <Text style={e.sub}>
                Já está no seu nome e entra automaticamente no total quando você contratar.
                {desconto.expiraEm
                  ? ` Válido até ${new Date(desconto.expiraEm).toLocaleDateString('pt-BR')}.`
                  : ''}
              </Text>
              <Botao
                titulo="Usar em um serviço"
                icone="briefcase-outline"
                aoTocar={() => router.replace('/(tabs)/despachante' as never)}
                estilo={{ alignSelf: 'stretch', marginTop: espaco.xl }}
              />
            </>
          ) : logado ? (
            <>
              <Text style={e.titulo}>Presente indisponível</Text>
              <Text style={e.sub}>
                Não encontramos um presente disponível agora. Fique de olho — a gente avisa quando
                tiver uma novidade pra você.
              </Text>
              <Botao
                titulo="Ver serviços"
                variante="secundario"
                aoTocar={() => router.replace('/(tabs)/despachante' as never)}
                estilo={{ alignSelf: 'stretch', marginTop: espaco.xl }}
              />
            </>
          ) : (
            <>
              <Text style={e.selo}>UM PRESENTE PARA VOCÊ</Text>
              <Text style={e.percentual}>10% OFF</Text>
              <Text style={e.titulo}>em qualquer serviço{'\n'}de despachante</Text>
              <Text style={e.sub}>
                Crie sua conta grátis para resgatar o desconto — ele fica guardado no seu nome.
              </Text>
              <Botao
                titulo="Criar conta e resgatar"
                icone="person-add-outline"
                aoTocar={() => router.push('/conta/cadastrar')}
                estilo={{ alignSelf: 'stretch', marginTop: espaco.xl }}
              />
              <Botao
                titulo="Já tenho conta"
                variante="secundario"
                icone="log-in-outline"
                aoTocar={() => router.push('/conta/entrar')}
                estilo={{ alignSelf: 'stretch', marginTop: espaco.sm }}
              />
            </>
          )}

          <ProvasSociais estilo={{ marginTop: espaco.xxl }} />
        </Animated.View>
      )}
    </Tela>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    conteudo: { paddingHorizontal: espaco.lg, paddingBottom: espaco.xl, alignItems: 'center' },
    coroa: {
      alignSelf: 'center',
      width: 76,
      height: 76,
      borderRadius: 38,
      backgroundColor: c.primarioFraco,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: `${c.primario}66`,
      alignItems: 'center',
      justifyContent: 'center',
      marginTop: espaco.lg,
    },
    selo: {
      ...tipo.etiqueta,
      color: c.primario,
      letterSpacing: 1.6,
      textAlign: 'center',
      marginTop: espaco.xl,
    },
    percentual: {
      ...tipo.numero,
      fontSize: 52,
      color: c.primario,
      textAlign: 'center',
      marginTop: espaco.xs,
    },
    titulo: { ...tipo.telaTitulo, fontSize: 22, color: c.texto, textAlign: 'center', marginTop: espaco.xs },
    sub: {
      ...tipo.corpo,
      color: c.textoMedio,
      textAlign: 'center',
      marginTop: espaco.md,
      lineHeight: 21,
      maxWidth: 330,
      alignSelf: 'center',
    },
  });
