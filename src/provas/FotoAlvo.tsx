import React, { useEffect, useState } from 'react';
import { Image, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { API_BASE } from '@/conta/config';

/** Visualiza a foto do alvo enviada pelo atirador (imagem original, sem análise). */
export function FotoAlvo({
  alvoUploadId,
  visivel,
  aoFechar,
}: {
  alvoUploadId: string;
  visivel: boolean;
  aoFechar: () => void;
}) {
  const p = useEstilos(folha);
  const uri = `${API_BASE}/uploads/${alvoUploadId}`;
  const [aspect, setAspect] = useState<number | null>(null);

  useEffect(() => {
    if (!visivel) return;
    Image.getSize(
      uri,
      (w, h) => h > 0 && setAspect(w / h),
      () => setAspect(1)
    );
  }, [uri, visivel]);

  return (
    <Modal visible={visivel} transparent animationType="slide" onRequestClose={aoFechar}>
      <View style={p.fundo}>
        <View style={p.topo}>
          <Text style={p.titulo}>Foto do alvo</Text>
          <Pressable onPress={aoFechar} hitSlop={10}>
            <Ionicons name="close" size={26} color="#fff" />
          </Pressable>
        </View>
        <View style={[p.quadro, aspect ? { aspectRatio: aspect } : { height: 320 }]}>
          <Image source={{ uri }} style={StyleSheet.absoluteFill} resizeMode="contain" />
        </View>
      </View>
    </Modal>
  );
}

const folha = (_c: Paleta) =>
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
    quadro: { width: '100%', borderRadius: raio.md, overflow: 'hidden', backgroundColor: '#000' },
  });
