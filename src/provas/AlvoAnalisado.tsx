import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { API_BASE } from '@/conta/config';
import type { AnaliseAlvo } from './tipos';

/**
 * Visualiza a foto do alvo: alterna entre a imagem ORIGINAL e a ANÁLISE DA IA,
 * que marca cada disparo identificado (sugestão — a pontuação oficial é a do
 * moderador). Os furos vêm com coordenadas normalizadas 0..1 do servidor.
 */
export function AlvoAnalisado({
  alvoUploadId,
  analise,
  visivel,
  aoFechar,
}: {
  alvoUploadId: string;
  analise: AnaliseAlvo | null;
  visivel: boolean;
  aoFechar: () => void;
}) {
  const c = useCores();
  const p = useEstilos(folha);
  const uri = `${API_BASE}/uploads/${alvoUploadId}`;
  const [aspect, setAspect] = useState<number | null>(null);
  const [modo, setModo] = useState<'ia' | 'original'>(analise ? 'ia' : 'original');

  useEffect(() => {
    if (!visivel) return;
    Image.getSize(
      uri,
      (w, h) => h > 0 && setAspect(w / h),
      () => setAspect(1)
    );
  }, [uri, visivel]);

  const temIa = Boolean(analise && analise.disparos.length > 0);

  return (
    <Modal visible={visivel} transparent animationType="slide" onRequestClose={aoFechar}>
      <View style={p.fundo}>
        <View style={p.topo}>
          <Text style={p.titulo}>Foto do alvo</Text>
          <Pressable onPress={aoFechar} hitSlop={10}>
            <Ionicons name="close" size={26} color="#fff" />
          </Pressable>
        </View>

        {temIa ? (
          <View style={p.alternador}>
            <Pressable
              onPress={() => setModo('ia')}
              style={[p.aba, modo === 'ia' && p.abaSel]}
            >
              <Text style={[p.abaTexto, modo === 'ia' && p.abaTextoSel]}>Análise da IA</Text>
            </Pressable>
            <Pressable
              onPress={() => setModo('original')}
              style={[p.aba, modo === 'original' && p.abaSel]}
            >
              <Text style={[p.abaTexto, modo === 'original' && p.abaTextoSel]}>Original</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={[p.quadro, aspect ? { aspectRatio: aspect } : { height: 320 }]}>
          <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
          {modo === 'ia' && analise
            ? analise.disparos.map((d, i) => (
                <View
                  key={i}
                  style={[p.marca, { left: `${d.x * 100}%`, top: `${d.y * 100}%` }]}
                >
                  <Text style={p.marcaTexto}>{i + 1}</Text>
                </View>
              ))
            : null}
        </View>

        {modo === 'ia' && analise ? (
          <View style={p.legenda}>
            <Text style={p.legendaForte}>
              IA: {analise.quantidade} disparo(s) · {analise.pontuacaoTotal} pts (sugestão)
            </Text>
            {analise.observacao ? (
              <Text style={p.legendaObs}>“{analise.observacao}”</Text>
            ) : null}
            <Text style={p.legendaNota}>
              A pontuação que vale é a confirmada pela liga na moderação.
            </Text>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    fundo: { flex: 1, backgroundColor: 'rgba(0,0,0,0.94)', padding: espaco.lg, justifyContent: 'center' },
    topo: {
      position: 'absolute',
      top: 52,
      left: espaco.lg,
      right: espaco.lg,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    titulo: { ...tipo.titulo, color: '#fff' },
    alternador: {
      flexDirection: 'row',
      alignSelf: 'center',
      backgroundColor: 'rgba(255,255,255,0.12)',
      borderRadius: raio.pill,
      padding: 3,
      marginBottom: espaco.md,
    },
    aba: { paddingHorizontal: espaco.lg, paddingVertical: 7, borderRadius: raio.pill },
    abaSel: { backgroundColor: c.primario },
    abaTexto: { ...tipo.corpoPequeno, color: '#fff', fontWeight: '600' },
    abaTextoSel: { color: c.sobrePrimario },
    quadro: {
      width: '100%',
      borderRadius: raio.md,
      overflow: 'hidden',
      backgroundColor: '#000',
    },
    marca: {
      position: 'absolute',
      width: 24,
      height: 24,
      marginLeft: -12,
      marginTop: -12,
      borderRadius: 12,
      borderWidth: 2,
      borderColor: '#F2C94C',
      backgroundColor: 'rgba(242,201,76,0.28)',
      alignItems: 'center',
      justifyContent: 'center',
    },
    marcaTexto: { ...tipo.etiqueta, fontSize: 11, color: '#fff', fontWeight: '700' },
    legenda: { marginTop: espaco.lg },
    legendaForte: { ...tipo.corpo, color: '#fff', fontWeight: '700', textAlign: 'center' },
    legendaObs: { ...tipo.corpoPequeno, color: 'rgba(255,255,255,0.8)', fontStyle: 'italic', textAlign: 'center', marginTop: 4 },
    legendaNota: { ...tipo.legenda, color: 'rgba(255,255,255,0.6)', textAlign: 'center', marginTop: 8 },
  });
