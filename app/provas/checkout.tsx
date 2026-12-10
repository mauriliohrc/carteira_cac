import React, { useRef, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView, type WebViewNavigation } from 'react-native-webview';

import { espaco, tipo, useCores, useEstilos, type Paleta } from '@/tema';

/**
 * Checkout hospedado do Asaas para a inscrição numa prova. Igual ao do
 * despachante: só abre o `invoiceUrl`; a confirmação do pagamento chega pelo
 * webhook do Asaas no servidor e a inscrição aparece como PAGA quando a tela da
 * prova recarrega (useFocusEffect). Aqui não tentamos detectar pagamento.
 */
export default function CheckoutProva() {
  const c = useCores();
  const s = useEstilos(folha);
  const inset = useSafeAreaInsets();
  const { url } = useLocalSearchParams<{ url: string }>();
  const [carregando, setCarregando] = useState(true);
  const webref = useRef<WebView>(null);

  function concluir() {
    // Volta para a tela da prova (que recarrega o status da inscrição no foco).
    // Nada de dismissAll: o checkout substituiu a tela de inscrição na pilha,
    // então um simples voltar cai direto no detalhe da prova.
    if (router.canGoBack()) router.back();
    else router.replace('/provas');
  }

  function aoTentarNavegar(req: WebViewNavigation): boolean {
    if (/^https?:/i.test(req.url)) return true;
    void Linking.openURL(req.url).catch(() => {});
    return false;
  }

  return (
    <View style={[s.raiz, { paddingTop: inset.top }]}>
      <View style={s.barra}>
        <Text style={s.titulo}>Pagamento da inscrição</Text>
        <Pressable onPress={concluir} hitSlop={8} style={s.fechar}>
          <Text style={s.fecharTexto}>Concluir</Text>
          <Ionicons name="close" size={20} color={c.texto} />
        </Pressable>
      </View>

      {url ? (
        <View style={{ flex: 1 }}>
          <WebView
            ref={webref}
            source={{ uri: url }}
            onLoadEnd={() => setCarregando(false)}
            onShouldStartLoadWithRequest={aoTentarNavegar}
            setSupportMultipleWindows={false}
            originWhitelist={['*']}
            javaScriptCanOpenWindowsAutomatically
            startInLoadingState
          />
          {carregando ? (
            <View style={s.carregando} pointerEvents="none">
              <ActivityIndicator color={c.primario} />
            </View>
          ) : null}
        </View>
      ) : (
        <View style={s.carregando}>
          <Text style={s.erro}>Checkout indisponível. Tente novamente.</Text>
        </View>
      )}
    </View>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    raiz: { flex: 1, backgroundColor: c.fundo },
    barra: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: espaco.lg,
      paddingVertical: espaco.md,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: c.borda,
    },
    titulo: { ...tipo.titulo, color: c.texto },
    fechar: { flexDirection: 'row', alignItems: 'center', gap: 4 },
    fecharTexto: { ...tipo.corpo, fontWeight: '600', color: c.texto },
    carregando: {
      position: 'absolute',
      top: 0,
      left: 0,
      right: 0,
      bottom: 0,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: c.fundo,
    },
    erro: { ...tipo.corpo, color: c.textoMedio, textAlign: 'center', padding: espaco.xl },
  });
