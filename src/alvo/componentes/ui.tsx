import { useMemo } from 'react';
import { Pressable, Text, View, StyleSheet, ViewStyle } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useC, FONTES, R, E, type CoresAlvo } from '../lib/tema';

export function Botao({
  titulo,
  onPress,
  tipo = 'primario',
  disabled,
  icone,
}: {
  titulo: string;
  onPress: () => void;
  tipo?: 'primario' | 'secundario' | 'perigo';
  disabled?: boolean;
  icone?: keyof typeof MaterialCommunityIcons.glyphMap;
}) {
  const C = useC();
  const estilos = useMemo(() => criarEstilos(C), [C]);
  const fundo = tipo === 'primario' ? C.acento : tipo === 'perigo' ? 'transparent' : 'transparent';
  const cor = tipo === 'primario' ? C.sobreAcento : tipo === 'perigo' ? C.perigo : C.texto;
  const borda = tipo === 'primario' ? C.acento : tipo === 'perigo' ? C.perigo : C.borda;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={({ pressed }) => [
        estilos.botao,
        { backgroundColor: fundo, borderColor: borda, opacity: disabled ? 0.45 : pressed ? 0.85 : 1 },
      ]}
    >
      {icone && <MaterialCommunityIcons name={icone} size={19} color={cor} />}
      <Text style={[estilos.botaoTxt, { color: cor }]}>{titulo}</Text>
    </Pressable>
  );
}

export function Cartao({ children, style }: { children: React.ReactNode; style?: ViewStyle }) {
  const C = useC();
  const estilos = useMemo(() => criarEstilos(C), [C]);
  return <View style={[estilos.cartao, style]}>{children}</View>;
}

export function Titulo({ children, nivel = 1 }: { children: React.ReactNode; nivel?: 1 | 2 }) {
  const C = useC();
  const estilos = useMemo(() => criarEstilos(C), [C]);
  return <Text style={nivel === 1 ? estilos.h1 : estilos.h2}>{children}</Text>;
}

const criarEstilos = (C: CoresAlvo) =>
  StyleSheet.create({
    botao: { flexDirection: 'row', gap: 8, paddingVertical: 14, paddingHorizontal: 18, borderRadius: R.pill, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center' },
    botaoTxt: { fontWeight: '700', fontSize: 15, letterSpacing: 0.2 },
    cartao: { backgroundColor: C.superficie, borderColor: C.borda, borderWidth: 1, borderRadius: R.lg, padding: E.lg },
    h1: { fontWeight: '800', color: C.texto, fontSize: 28, letterSpacing: 0.5 },
    h2: { fontWeight: '700', color: C.texto, fontSize: 20, letterSpacing: 0.3 },
  });
