import React from 'react';
import { Tabs } from 'expo-router';

import { useCores } from '@/tema';
import { BarraAbas, type IconeAba } from '@/ui/BarraAbas';

/**
 * Ícone de cada aba. Ionicons preenche quando a aba fica ativa; a pistola (sem
 * equivalente no Ionicons) vem do MaterialCommunityIcons. Casa · Pistola ·
 * Maleta · Pegada · Perfil.
 */
const ICONES: Record<string, IconeAba> = {
  index: { lib: 'ion', nome: 'home' },
  acervo: { lib: 'mci', nome: 'pistol' },
  despachante: { lib: 'ion', nome: 'briefcase' },
  alvo: { lib: 'mci', nome: 'target' },
  caca: { lib: 'ion', nome: 'paw' },
  pessoais: { lib: 'ion', nome: 'person' },
};

export default function LayoutAbas() {
  const c = useCores();

  return (
    <Tabs
      tabBar={(props) => <BarraAbas {...props} icones={ICONES} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: c.fundo },
      }}
    >
      {/* Ordem da barra: Painel, Acervo, Serviços, Alvo, Caça, Meus docs. A barra
          (BarraAbas) é uma pílula flutuante só de ícones, sem destaque central. */}
      <Tabs.Screen name="index" options={{ title: 'Painel' }} />
      {/* Acervo e habitualidade moram na mesma aba, em duas faces do mesmo
          assunto: gastar duas das posições no mesmo tema seria caro. */}
      <Tabs.Screen name="acervo" options={{ title: 'Acervo' }} />
      <Tabs.Screen name="despachante" options={{ title: 'Serviços' }} />
      <Tabs.Screen name="alvo" options={{ title: 'Alvo' }} />
      <Tabs.Screen name="caca" options={{ title: 'Caça' }} />
      <Tabs.Screen name="pessoais" options={{ title: 'Meus docs' }} />
    </Tabs>
  );
}
