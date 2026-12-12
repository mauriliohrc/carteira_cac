import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Analise } from '@/alvo/telas/Analise';
import { useCores } from '@/tema';

/**
 * Aba "Alvo": análise de tiro portada do app Meu Alvo (coach de técnica —
 * marcação manual + diagnóstico geométrico, sem IA). Segue o tema do Carteira
 * CAC (claro/escuro). A folga da tab bar flutuante é tratada dentro das telas.
 */
export default function AbaAlvo() {
  const top = useSafeAreaInsets().top;
  const c = useCores();
  return (
    <View style={{ flex: 1, backgroundColor: c.fundo, paddingTop: top }}>
      <Analise />
    </View>
  );
}
