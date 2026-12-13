import React from 'react';
import { View } from 'react-native';

import { espaco } from '@/tema';
import { BotaoDocumentos } from './BotaoDocumentos';
import { BotaoMais } from './BotaoMais';

/**
 * Ações padrão do canto direito do cabeçalho: "Meus documentos" e "Mais"
 * (ajustes). Ambos deixaram de ser abas e viraram botões aqui. A caixa de
 * avisos foi removida — as notificações são tratadas em tempo real quando o
 * usuário está no app, então não há mais um sino/inbox.
 */
export function AcoesCabecalho({ antes }: { antes?: React.ReactNode }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: espaco.md }}>
      {antes}
      <BotaoDocumentos />
      <BotaoMais />
    </View>
  );
}
