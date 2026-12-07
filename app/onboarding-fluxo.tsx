import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { Botao } from '@/ui/base';
import { useApp } from '@/estado/AppContext';
import { useConta } from '@/conta/ContaContext';
import { CHAVES, gravarConfig } from '@/db/config';
import { AnalisandoDocumento } from '@/ui/AnalisandoDocumento';
import { capturarCraf, capturarDocumentoPessoal } from '@/ui/onboardingAcervo';
import { registrarOfertaExibida } from '@/liga/oferta';
import { registrarEvento, type PassoOnb } from '@/metricas';

/**
 * Fluxo guiado único: conta → validar e-mail → qualificação → CR/Posse/Porte →
 * CRAF → filiação → liga.
 *
 * Os passos são DERIVADOS do estado (está logado? e-mail confirmado? já é CAC?
 * tem equipamento? tem documento? tem arma? é filiado?), não uma máquina manual.
 * Assim ele "retoma" sozinho ao voltar das telas de conta e serve tanto ao novo
 * usuário quanto a quem já tem conta mas ainda não cadastrou nada. Nada é
 * obrigatório: dá para pular cada passo.
 *
 * A QUALIFICAÇÃO roteia quem ainda não é do mundo CAC: quem não é CAC nem tem
 * equipamento é convidado a se tornar CAC (serviço de despachante); quem não tem
 * interesse entra no app sem pressão. A captura de documento/CRAF NÃO abre
 * formulário: sobe o arquivo, a IA lê e a gente cria o esqueleto do acervo.
 */
export default function OnboardingFluxo() {
  const c = useCores();
  const p = useEstilos(folha);
  const inset = useSafeAreaInsets();
  const { logado, usuario } = useConta();
  const { documentos, armas, recarregar } = useApp();

  const [pulouConta, setPulouConta] = useState(false);
  const [pulouValidar, setPulouValidar] = useState(false);
  const [pulouCR, setPulouCR] = useState(false);
  const [pulouCRAF, setPulouCRAF] = useState(false);
  const [analisando, setAnalisando] = useState(false);
  const [ocupado, setOcupado] = useState(false);

  // Qualificação (respostas efêmeras, como os "pulou*"): já é CAC? tem
  // equipamento (posse/porte)? recusou se tornar CAC? já é filiado a um clube?
  const [ehCac, setEhCac] = useState<boolean | null>(null);
  const [temEquip, setTemEquip] = useState<boolean | null>(null);
  const [recusouCac, setRecusouCac] = useState(false);
  const [filiado, setFiliado] = useState<boolean | null>(null);

  type Etapa =
    | 'conta'
    | 'validar'
    | 'q-cac'
    | 'q-equip'
    | 'q-interesse'
    | 'despedida'
    | 'cr'
    | 'craf'
    | 'q-filiado'
    | 'premium';

  const etapa: Etapa = !logado && !pulouConta
    ? 'conta'
    : logado && usuario && !usuario.emailVerificado && !pulouValidar
      ? 'validar'
      : ehCac === null
        ? 'q-cac'
        : ehCac === false && temEquip === null
          ? 'q-equip'
          : ehCac === false && temEquip === false && !recusouCac
            ? 'q-interesse'
            : ehCac === false && temEquip === false && recusouCac
              ? 'despedida'
              : // A partir daqui a pessoa está qualificada (é CAC ou tem equipamento).
                documentos.length === 0 && !pulouCR
                ? 'cr'
                : !pulouCRAF
                  ? 'craf'
                  : filiado === null
                    ? 'q-filiado'
                    : 'premium';

  // Métricas do funil: 'onb_iniciou' uma vez e 'onb_passo_entrou' na 1ª vez que
  // cada passo aparece. O passo 'premium' vira 'liga' (nome do funil no server).
  // Chegar à liga também é a 1ª oferta: agenda o cooldown da reconversão e marca
  // 'liga_vista', tudo aqui para não disparar duas vezes.
  const iniciouRegistrado = useRef(false);
  const passosVistos = useRef<Set<PassoOnb>>(new Set());
  const ofertaRegistrada = useRef(false);
  useEffect(() => {
    if (!iniciouRegistrado.current) {
      iniciouRegistrado.current = true;
      void registrarEvento('onb_iniciou');
    }
    const passo = passoDoFunil(etapa);
    if (passo && !passosVistos.current.has(passo)) {
      passosVistos.current.add(passo);
      void registrarEvento('onb_passo_entrou', { passo });
    }
    if (etapa === 'premium' && !ofertaRegistrada.current) {
      ofertaRegistrada.current = true;
      void registrarEvento('liga_vista');
      void registrarOfertaExibida();
    }
  }, [etapa]);

  // Animação de entrada: cada troca de passo entra com um leve fade + subida.
  // Sutil de propósito — dá vida ao fluxo sem roubar a atenção do conteúdo.
  const anim = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    anim.setValue(0);
    Animated.timing(anim, {
      toValue: 1,
      duration: 340,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [etapa, anim]);
  const animEstilo = {
    opacity: anim,
    transform: [{ translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }],
  };

  // O passo do CRAF é um laço: enviou um, perguntamos "mais um?" e só saímos
  // quando ele disser que não quer mais. Assim ele cadastra o acervo inteiro já
  // no onboarding — e vê, logo em seguida, quanta coisa o Premium destrava.
  const jaInseriuCraf = armas.length > 0;

  const concluir = async () => {
    void registrarEvento('onb_concluiu');
    await gravarConfig(CHAVES.onboardingFluxo, '1').catch(() => {});
    router.back();
  };

  // "Quero me tornar um CAC": encerra o onboarding e cai DIRETO no teste de
  // perfil (checklist). De lá a pessoa escolhe seguir para o serviço ou não.
  // `replace` para o fluxo não ficar embaixo.
  const irParaChecklistCac = async () => {
    void registrarEvento('onb_tornar_cac');
    await gravarConfig(CHAVES.onboardingFluxo, '1').catch(() => {});
    router.replace('/checklist-cac' as never);
  };

  const enviarCR = async () => {
    if (ocupado) return;
    setOcupado(true);
    try {
      const r = await capturarDocumentoPessoal('CR', setAnalisando);
      if (r === 'criado') {
        void registrarEvento('onb_doc_subiu', { passo: 'cr', meta: { tipo: 'CR' } });
        await recarregar(); // documentos.length muda → avança
      }
    } finally {
      setOcupado(false);
    }
  };

  const enviarCRAF = async () => {
    if (ocupado) return;
    setOcupado(true);
    try {
      const r = await capturarCraf(setAnalisando);
      if (r === 'criado') {
        void registrarEvento('onb_doc_subiu', { passo: 'craf', meta: { tipo: 'CRAF' } });
        await recarregar(); // armas.length muda → avança
      }
    } finally {
      setOcupado(false);
    }
  };

  return (
    <View style={[p.fundo, { paddingTop: inset.top + espaco.lg, paddingBottom: inset.bottom + espaco.lg }]}>
      <ScrollView contentContainerStyle={p.conteudo} showsVerticalScrollIndicator={false}>
        <Animated.View style={animEstilo}>
          {etapa === 'conta' ? (
            <Passo
              p={p}
              c={c}
              selo="SUA CONTA NA NUVEM"
              icone="cloud-upload"
              titulo={'Seu acervo seguro\nem qualquer aparelho'}
              sub="Com uma conta grátis, seu acervo sincroniza na nuvem e você acessa de qualquer celular. Sem conta, tudo fica só neste aparelho."
              itens={[
                { icone: 'cloud-done-outline', texto: 'Backup automático — nada se perde' },
                { icone: 'phone-portrait-outline', texto: 'Troque de celular sem perder o acervo' },
                { icone: 'document-attach-outline', texto: 'Documentos e fotos sincronizados' },
              ]}
            />
          ) : null}

          {etapa === 'validar' ? (
            <Passo
              p={p}
              c={c}
              selo="CONFIRME SEU E-MAIL"
              icone="mail-unread"
              titulo={'Falta confirmar\nseu e-mail'}
              sub={`Sua conta foi criada, mas ainda não está ativa. Enviamos um código para ${usuario?.email ?? 'seu e-mail'}. Confirmar ativa a conta e protege seus dados.`}
            />
          ) : null}

          {etapa === 'q-cac' ? (
            <Passo
              p={p}
              c={c}
              selo="VAMOS COMEÇAR"
              icone="shield-checkmark"
              titulo={'Você já é CAC?'}
              sub="Colecionador, Atirador desportivo ou Caçador com registro no Exército."
            />
          ) : null}

          {etapa === 'q-equip' ? (
            <Passo
              p={p}
              c={c}
              selo="QUASE LÁ"
              icone="documents"
              titulo={'Você já tem\nalgum equipamento?'}
              sub="Arma de fogo registrada em posse ou porte — de defesa pessoal ou de qualquer natureza."
            />
          ) : null}

          {etapa === 'q-interesse' ? (
            <Passo
              p={p}
              c={c}
              selo="DÊ O PRIMEIRO PASSO"
              icone="medal"
              titulo={'Quer se tornar\num CAC?'}
              sub="Atirador esportivo, caçador ou colecionador. A gente cuida de todo o processo do seu registro no Exército, do início ao fim."
            />
          ) : null}

          {etapa === 'despedida' ? (
            <Passo
              p={p}
              c={c}
              selo="TUDO CERTO"
              icone="happy"
              titulo={'O app fica aqui\nquando você precisar'}
              sub="Quando quiser dar entrada no seu registro ou cadastrar um equipamento, é só voltar. Sem pressa."
            />
          ) : null}

          {etapa === 'cr' ? (
            <Passo
              p={p}
              c={c}
              selo="PASSO 1 · SEU REGISTRO"
              icone="ribbon"
              titulo={'Envie seu CR,\nPosse ou Porte'}
              sub="Só tire uma foto ou escolha o PDF — a IA lê o documento e preenche tudo pra você. Nada de formulário: o que faltar, você completa depois."
            />
          ) : null}

          {etapa === 'craf' && !jaInseriuCraf ? (
            <Passo
              p={p}
              c={c}
              selo="PASSO 2 · SUA ARMA"
              icone="shield-checkmark"
              titulo={'Envie o CRAF\nde uma arma'}
              sub="Suba o CRAF e a IA cria a ficha da arma automaticamente, com o documento já anexado. Você revisa e ajusta quando quiser."
            />
          ) : null}

          {etapa === 'craf' && jaInseriuCraf ? (
            <Passo
              p={p}
              c={c}
              selo={`${armas.length} ARMA${armas.length > 1 ? 'S' : ''} NO ACERVO`}
              icone="checkmark-circle"
              titulo={'Deseja inserir\nmais um CRAF?'}
              sub="Tem mais de uma arma? Adicione o CRAF de cada uma agora — a IA monta a ficha de todas. Pare quando terminar."
            />
          ) : null}

          {etapa === 'q-filiado' ? (
            <Passo
              p={p}
              c={c}
              selo="SOBRE SUA ENTIDADE"
              icone="people"
              titulo={'Você é filiado a um\nclube de tiro hoje?'}
              sub="A lei exige vínculo com uma entidade de tiro para o atirador manter o registro ativo."
            />
          ) : null}

          {etapa === 'premium' && filiado === false ? (
            <Passo
              p={p}
              c={c}
              selo="VOCÊ PRECISA DE UMA ENTIDADE"
              icone="ribbon"
              titulo={'Filie-se a uma\nentidade de tiro'}
              sub="Sem vínculo com uma entidade de tiro você não mantém o registro ativo nem comprova habitualidade. Filie-se à nossa liga e resolva isso agora — com validade na Polícia Federal e assessoria jurídica."
              itens={[
                { icone: 'shield-checkmark-outline', texto: 'Vínculo de 1 ano válido na PF' },
                { icone: 'ribbon-outline', texto: 'Liga formalizada · responsáveis +10 anos no mercado' },
                { icone: 'card-outline', texto: 'Carteirinha e certificado de filiação' },
                { icone: 'sparkles-outline', texto: 'Premium completo do app incluso' },
              ]}
            />
          ) : null}

          {etapa === 'premium' && filiado !== false ? (
            <Passo
              p={p}
              c={c}
              selo="FILIE-SE À LIGA"
              icone="ribbon"
              titulo={'Leve sua filiação\npara a nossa liga'}
              sub="Você já tem uma entidade — some a nossa liga quando quiser: vínculo válido na PF, assessoria jurídica, preço de filiado nos serviços e o Premium completo do app."
              itens={[
                { icone: 'shield-checkmark-outline', texto: 'Vínculo de 1 ano válido na PF' },
                { icone: 'pricetags-outline', texto: 'Preço de filiado em todos os serviços' },
                { icone: 'sparkles-outline', texto: 'Premium completo do app incluso' },
              ]}
            />
          ) : null}
        </Animated.View>
      </ScrollView>

      <View style={p.rodape}>
        {etapa === 'conta' ? (
          <>
            <Botao titulo="Criar conta grátis" icone="person-add-outline" aoTocar={() => router.push('/conta/cadastrar')} />
            <Botao
              titulo="Já tenho conta"
              variante="secundario"
              icone="log-in-outline"
              aoTocar={() => router.push('/conta/entrar')}
              estilo={{ marginTop: espaco.sm }}
            />
            <Pular
              titulo="Usar sem conta"
              aoTocar={() => {
                void registrarEvento('onb_pulou', { passo: 'conta' });
                setPulouConta(true);
              }}
            />
          </>
        ) : null}

        {etapa === 'validar' ? (
          <>
            <Botao titulo="Confirmar e-mail agora" icone="mail-open-outline" aoTocar={() => router.push('/conta/verificar')} />
            <Pular
              titulo="Agora não"
              aoTocar={() => {
                void registrarEvento('onb_pulou', { passo: 'validar' });
                setPulouValidar(true);
              }}
            />
          </>
        ) : null}

        {etapa === 'q-cac' ? (
          <>
            <Botao titulo="Sim, já sou CAC" icone="checkmark" aoTocar={() => setEhCac(true)} />
            <Botao
              titulo="Ainda não"
              variante="secundario"
              aoTocar={() => setEhCac(false)}
              estilo={{ marginTop: espaco.sm }}
            />
          </>
        ) : null}

        {etapa === 'q-equip' ? (
          <>
            <Botao titulo="Sim, tenho (posse ou porte)" icone="checkmark" aoTocar={() => setTemEquip(true)} />
            <Botao
              titulo="Não tenho equipamento"
              variante="secundario"
              aoTocar={() => setTemEquip(false)}
              estilo={{ marginTop: espaco.sm }}
            />
          </>
        ) : null}

        {etapa === 'q-interesse' ? (
          <>
            <Botao
              titulo="Quero me tornar um CAC"
              icone="medal-outline"
              aoTocar={() => void irParaChecklistCac()}
            />
            <Pular
              titulo="Não tenho interesse"
              aoTocar={() => {
                void registrarEvento('onb_sem_interesse');
                setRecusouCac(true);
              }}
            />
          </>
        ) : null}

        {etapa === 'despedida' ? (
          <Botao titulo="Entrar no app" icone="arrow-forward" aoTocar={() => void concluir()} />
        ) : null}

        {etapa === 'cr' ? (
          <>
            <Botao titulo="Enviar documento" icone="scan-outline" aoTocar={enviarCR} carregando={ocupado} />
            <Pular
              titulo="Pular por enquanto"
              aoTocar={() => {
                void registrarEvento('onb_pulou', { passo: 'cr' });
                setPulouCR(true);
              }}
            />
          </>
        ) : null}

        {etapa === 'craf' && !jaInseriuCraf ? (
          <>
            <Botao titulo="Enviar CRAF" icone="scan-outline" aoTocar={enviarCRAF} carregando={ocupado} />
            <Pular
              titulo="Pular por enquanto"
              aoTocar={() => {
                void registrarEvento('onb_pulou', { passo: 'craf' });
                setPulouCRAF(true);
              }}
            />
          </>
        ) : null}

        {etapa === 'craf' && jaInseriuCraf ? (
          <>
            <Botao titulo="Inserir mais um CRAF" icone="add" aoTocar={enviarCRAF} carregando={ocupado} />
            <Pular titulo="Não, continuar" aoTocar={() => setPulouCRAF(true)} />
          </>
        ) : null}

        {etapa === 'q-filiado' ? (
          <>
            <Botao titulo="Sim, já sou filiado" icone="checkmark" aoTocar={() => setFiliado(true)} />
            <Botao
              titulo="Ainda não sou filiado"
              variante="secundario"
              aoTocar={() => setFiliado(false)}
              estilo={{ marginTop: espaco.sm }}
            />
          </>
        ) : null}

        {etapa === 'premium' ? (
          <>
            <Botao
              titulo={filiado === false ? 'Quero me filiar agora' : 'Quero me filiar à liga'}
              icone="ribbon"
              aoTocar={() => {
                void registrarEvento('liga_filiou');
                router.push('/filiacao');
              }}
            />
            <Botao
              titulo="Ver só o Premium do app"
              variante="secundario"
              icone="star-outline"
              aoTocar={() => {
                void registrarEvento('liga_mensal');
                router.push('/premium');
              }}
              estilo={{ marginTop: espaco.sm }}
            />
            <Pular
              titulo={filiado === false ? 'Depois eu me filio' : 'Continuar grátis com 1 arma'}
              aoTocar={() => {
                void registrarEvento('liga_recusou');
                void concluir();
              }}
            />
          </>
        ) : null}

        <Text style={p.rodapeNota}>Você pode completar tudo depois, direto no app.</Text>
      </View>

      <AnalisandoDocumento visivel={analisando} />
    </View>
  );
}

/** Passo do onboarding → passo do funil (métrica). `despedida` não conta. */
function passoDoFunil(etapa: string): PassoOnb | null {
  switch (etapa) {
    case 'conta':
      return 'conta';
    case 'validar':
      return 'validar';
    case 'q-cac':
    case 'q-equip':
    case 'q-interesse':
      return 'qualificacao';
    case 'cr':
      return 'cr';
    case 'craf':
      return 'craf';
    case 'q-filiado':
      return 'filiado';
    case 'premium':
      return 'liga';
    default:
      return null;
  }
}

function Passo({
  p,
  c,
  selo,
  icone,
  titulo,
  sub,
  itens,
}: {
  p: ReturnType<typeof useEstilos<ReturnType<typeof folha>>>;
  c: ReturnType<typeof useCores>;
  selo: string;
  icone: keyof typeof Ionicons.glyphMap;
  titulo: string;
  sub: string;
  itens?: { icone: keyof typeof Ionicons.glyphMap; texto: string }[];
}) {
  return (
    <>
      <View style={p.selo}>
        <Ionicons name={icone} size={28} color={c.primario} />
        <Text style={p.seloTexto}>{selo}</Text>
      </View>
      <Text style={p.titulo}>{titulo}</Text>
      <Text style={p.sub}>{sub}</Text>
      {itens?.length ? (
        <View style={p.lista}>
          {itens.map((it) => (
            <View key={it.texto} style={p.item}>
              <Ionicons name={it.icone} size={20} color={c.primario} />
              <Text style={p.itemTexto}>{it.texto}</Text>
            </View>
          ))}
        </View>
      ) : null}
    </>
  );
}

/**
 * Ação de pular/dispensar um passo. De propósito discreta — texto pequeno e
 * apagado, quase um link — para não competir com a ação principal e manter o
 * usuário no caminho que queremos no onboarding.
 */
function Pular({ titulo, aoTocar }: { titulo: string; aoTocar: () => void }) {
  const p = useEstilos(folha);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={aoTocar}
      hitSlop={espaco.md}
      style={({ pressed }) => [p.pular, pressed ? { opacity: 0.5 } : null]}
    >
      <Text style={p.pularTexto}>{titulo}</Text>
    </Pressable>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    fundo: { flex: 1, backgroundColor: c.fundo, paddingHorizontal: espaco.xl },
    pular: { alignSelf: 'center', paddingVertical: espaco.sm, marginTop: espaco.md },
    pularTexto: {
      ...tipo.legenda,
      fontSize: 13,
      color: c.textoFraco,
      textDecorationLine: 'underline',
    },
    conteudo: { flexGrow: 1, justifyContent: 'center', paddingVertical: espaco.xl },
    selo: {
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.sm,
      paddingHorizontal: espaco.lg,
      paddingVertical: espaco.sm,
      borderRadius: raio.lg,
      backgroundColor: c.primarioFraco,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: `${c.primario}66`,
      marginBottom: espaco.xl,
    },
    seloTexto: { ...tipo.etiqueta, fontSize: 11.5, letterSpacing: 1.5, color: c.primario, fontWeight: '800' },
    titulo: { ...tipo.titulo, fontSize: 25, color: c.texto, textAlign: 'center' },
    sub: { ...tipo.corpo, color: c.textoMedio, textAlign: 'center', marginTop: espaco.md, lineHeight: 22 },
    lista: {
      marginTop: espaco.xxl,
      gap: espaco.md,
      backgroundColor: c.superficie,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      borderRadius: raio.lg,
      padding: espaco.lg,
    },
    item: { flexDirection: 'row', alignItems: 'center', gap: espaco.md },
    itemTexto: { flex: 1, ...tipo.corpo, color: c.texto },
    rodape: { paddingTop: espaco.md },
    rodapeNota: { ...tipo.legenda, color: c.textoFraco, textAlign: 'center', marginTop: espaco.sm },
  });
