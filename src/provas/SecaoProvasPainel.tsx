import React, { useCallback, useEffect, useState } from 'react';
import { AppState, Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { Secao } from '@/ui/base';
import { formatarData, listarProvas } from './api';
import type { Prova } from './tipos';

const QUANTIDADE = 3;

/**
 * Prévia das provas da liga abertas, no fim do Painel. "Ver tudo" leva à lista.
 * Falha em silêncio (some) quando offline, sem conta ou sem provas elegíveis.
 */
export function SecaoProvasPainel() {
  const p = useEstilos(folha);
  const [itens, setItens] = useState<Prova[] | null>(null);

  const carregar = useCallback(() => {
    let vivo = true;
    listarProvas()
      .then((r) => vivo && setItens(r))
      .catch(() => vivo && setItens((atual) => atual ?? []));
    return () => {
      vivo = false;
    };
  }, []);

  useFocusEffect(carregar);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') carregar();
    });
    return () => sub.remove();
  }, [carregar]);

  if (!itens || itens.length === 0) return null;

  return (
    <Secao
      titulo="Provas da Liga"
      acao={
        itens.length > QUANTIDADE ? (
          <Pressable onPress={() => router.push('/provas')} hitSlop={10}>
            <Text style={p.verTudo}>Ver tudo</Text>
          </Pressable>
        ) : null
      }
    >
      <View style={{ gap: espaco.sm }}>
        {itens.slice(0, QUANTIDADE).map((pr) => (
          <CartaoProvaMini
            key={pr.id}
            prova={pr}
            aoTocar={() => router.push({ pathname: '/provas/[id]', params: { id: pr.id } })}
          />
        ))}
      </View>
    </Secao>
  );
}

function CartaoProvaMini({ prova, aoTocar }: { prova: Prova; aoTocar: () => void }) {
  const c = useCores();
  const p = useEstilos(folha);
  const agora = Date.now();
  const emAndamento =
    new Date(prova.dataInicio).getTime() <= agora && agora <= new Date(prova.dataFim).getTime();
  const inscrito = prova.minhasInscricoes.length > 0;
  return (
    <Pressable
      onPress={aoTocar}
      accessibilityRole="button"
      accessibilityLabel={`Prova ${prova.nome}`}
      style={({ pressed }) => [p.cartao, pressed ? { opacity: 0.7 } : null]}
    >
      {prova.bannerUrl ? (
        <Image source={{ uri: prova.bannerUrl }} style={p.miniatura} resizeMode="cover" resizeMethod="resize" />
      ) : (
        <View style={[p.miniatura, p.miniaturaVazia]}>
          <Ionicons name="ribbon-outline" size={18} color={c.latao} />
        </View>
      )}
      <View style={{ flex: 1 }}>
        <View style={p.topo}>
          {emAndamento ? <View style={[p.ponto, { backgroundColor: c.primario }]} /> : null}
          <Text style={p.meta} numberOfLines={1}>
            {emAndamento ? 'INSCRIÇÕES ABERTAS' : 'EM BREVE'}
            {inscrito ? ' · INSCRITO' : ''}
          </Text>
        </View>
        <Text style={p.titulo} numberOfLines={2}>
          {prova.nome}
        </Text>
        <Text style={p.periodo}>
          {formatarData(prova.dataInicio)} – {formatarData(prova.dataFim)} ·{' '}
          {prova.modalidades.length} modalidade{prova.modalidades.length === 1 ? '' : 's'}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={16} color={c.textoFraco} />
    </Pressable>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    verTudo: { fontSize: 12.5, fontWeight: '600', color: c.primario },
    cartao: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.md,
      backgroundColor: c.superficie,
      borderRadius: raio.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      padding: espaco.md,
    },
    miniatura: { width: 48, height: 48, borderRadius: raio.sm, backgroundColor: c.superficieAlta },
    miniaturaVazia: {
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: `${c.latao}55`,
      backgroundColor: c.lataoFraco,
    },
    topo: { flexDirection: 'row', alignItems: 'center', gap: 5, marginBottom: 3 },
    ponto: { width: 6, height: 6, borderRadius: 3 },
    meta: { ...tipo.etiqueta, fontSize: 9, color: c.primario, flex: 1 },
    titulo: { ...tipo.subtitulo, fontSize: 14, color: c.texto },
    periodo: { ...tipo.legenda, color: c.textoFraco, marginTop: 2 },
  });
