import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Image,
  Pressable,
  RefreshControl,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { Tela, Vazio } from '@/ui/base';
import { ErroConta } from '@/conta/api';
import { formatarData, listarProvas, reais } from '@/provas/api';
import type { Prova } from '@/provas/tipos';

export default function Provas() {
  const c = useCores();
  const p = useEstilos(folha);

  const [itens, setItens] = useState<Prova[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [atualizando, setAtualizando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      setItens(await listarProvas());
    } catch (e) {
      setErro(e instanceof ErroConta ? e.message : 'Não foi possível carregar as provas.');
    } finally {
      setCarregando(false);
      setAtualizando(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void carregar();
    }, [carregar])
  );

  const aoAtualizar = useCallback(() => {
    setAtualizando(true);
    void carregar();
  }, [carregar]);

  if (carregando) {
    return (
      <Tela voltar rolavel={false} tituloCabecalho="Provas da Liga">
        <View style={p.centro}>
          <ActivityIndicator color={c.primario} />
        </View>
      </Tela>
    );
  }

  if (erro && itens.length === 0) {
    return (
      <Tela voltar tituloCabecalho="Provas da Liga">
        <Vazio icone="cloud-offline-outline" titulo="Sem conexão" descricao={erro} />
      </Tela>
    );
  }

  return (
    <Tela voltar rolavel={false} tituloCabecalho="Provas da Liga">
      <FlatList
        data={itens}
        keyExtractor={(x) => x.id}
        contentContainerStyle={p.lista}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl refreshing={atualizando} onRefresh={aoAtualizar} tintColor={c.primario} />
        }
        ListEmptyComponent={
          <Vazio
            icone="ribbon-outline"
            titulo="Nenhuma prova aberta"
            descricao="Quando a liga abrir uma prova para você, ela aparece aqui com inscrição e ranking."
          />
        }
        renderItem={({ item }) => (
          <CartaoProva
            prova={item}
            aoTocar={() => router.push({ pathname: '/provas/[id]', params: { id: item.id } })}
          />
        )}
      />
    </Tela>
  );
}

function CartaoProva({ prova, aoTocar }: { prova: Prova; aoTocar: () => void }) {
  const c = useCores();
  const p = useEstilos(folha);
  const agora = Date.now();
  const emAndamento =
    new Date(prova.dataInicio).getTime() <= agora && agora <= new Date(prova.dataFim).getTime();
  const inscrito = prova.minhasInscricoes.length > 0;
  const aPartirDe = prova.modalidades.reduce<number | null>((min, m) => {
    if (min === null) return m.valorCentavos;
    return Math.min(min, m.valorCentavos);
  }, null);

  return (
    <Pressable
      onPress={aoTocar}
      accessibilityRole="button"
      accessibilityLabel={`Prova ${prova.nome}`}
      style={({ pressed }) => [p.cartao, pressed ? { opacity: 0.75 } : null]}
    >
      {prova.bannerUrl ? (
        <Image source={{ uri: prova.bannerUrl }} style={p.imagem} resizeMode="cover" />
      ) : (
        <View style={[p.imagem, p.imagemVazia]}>
          <Ionicons name="ribbon-outline" size={32} color={c.latao} />
        </View>
      )}
      <View style={p.corpo}>
        <View style={p.topo}>
          {emAndamento ? <View style={p.ponto} /> : null}
          <Text style={p.meta} numberOfLines={1}>
            {emAndamento ? 'INSCRIÇÕES ABERTAS' : 'EM BREVE'}
          </Text>
          {inscrito ? (
            <View style={p.selo}>
              <Ionicons name="checkmark-circle" size={12} color={c.primario} />
              <Text style={p.seloTexto}>Inscrito</Text>
            </View>
          ) : null}
        </View>
        <Text style={p.titulo} numberOfLines={2}>
          {prova.nome}
        </Text>
        {prova.descricao ? (
          <Text style={p.descricao} numberOfLines={2}>
            {prova.descricao}
          </Text>
        ) : null}
        <View style={p.rodape}>
          <Ionicons name="calendar-outline" size={13} color={c.textoFraco} />
          <Text style={p.rodapeTexto}>
            {formatarData(prova.dataInicio)} – {formatarData(prova.dataFim)}
          </Text>
          <Text style={p.rodapeTexto}>
            · {prova.modalidades.length} modalidade{prova.modalidades.length === 1 ? '' : 's'}
          </Text>
          {aPartirDe !== null ? (
            <Text style={p.rodapeValor}>
              · {aPartirDe === 0 ? 'Grátis' : `a partir de ${reais(aPartirDe)}`}
            </Text>
          ) : null}
        </View>
      </View>
    </Pressable>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    centro: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    lista: { paddingHorizontal: espaco.lg, paddingBottom: 48, gap: espaco.md },
    cartao: {
      backgroundColor: c.superficie,
      borderRadius: raio.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      overflow: 'hidden',
    },
    imagem: { width: '100%', height: 150, backgroundColor: c.superficieAlta },
    imagemVazia: { alignItems: 'center', justifyContent: 'center', backgroundColor: c.lataoFraco },
    corpo: { padding: espaco.lg },
    topo: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
    ponto: { width: 7, height: 7, borderRadius: 4, backgroundColor: c.primario },
    meta: { ...tipo.etiqueta, fontSize: 10, color: c.primario, flex: 1 },
    selo: { flexDirection: 'row', alignItems: 'center', gap: 3 },
    seloTexto: { ...tipo.etiqueta, fontSize: 10, color: c.primario },
    titulo: { ...tipo.titulo, fontSize: 17, color: c.texto },
    descricao: { ...tipo.corpoPequeno, color: c.textoFraco, marginTop: 5 },
    rodape: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 5,
      marginTop: espaco.md,
      flexWrap: 'wrap',
    },
    rodapeTexto: { ...tipo.legenda, color: c.textoFraco },
    rodapeValor: { ...tipo.legenda, color: c.latao, fontWeight: '700' },
  });
