import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import * as FS from 'expo-file-system/legacy';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';

import { espaco, raio, tipo, useCores, useEstilos, type Paleta } from '@/tema';
import { Botao, Cartao, Secao, Tela, Vazio } from '@/ui/base';
import { avisar, confirmar as confirmarDialogo } from '@/ui/dialogo';
import { useApp } from '@/estado/AppContext';
import { ErroConta } from '@/conta/api';
import { inscrever, obterProva, reais } from '@/provas/api';
import { ROTULO_CATEGORIA_ARMAMENTO, type Modalidade, type Prova } from '@/provas/tipos';

/** Mensagens amigáveis para os códigos de erro do servidor. */
const MENSAGEM_ERRO: Record<string, string> = {
  ja_inscrito: 'Você já está inscrito nesta modalidade.',
  celular_requerido: 'Cadastre seu celular no perfil antes de pagar a inscrição.',
  prova_encerrada: 'O prazo desta prova já encerrou.',
  prova_indisponivel: 'Esta prova não está mais disponível.',
  filiacao_requerida: 'Você precisa de uma filiação ativa na liga para se inscrever.',
  craf_invalido: 'O arquivo do CRAF é inválido. Reenvie o documento.',
  craf_muito_grande: 'O arquivo do CRAF é muito grande (máx. 8 MB).',
};

export default function InscreverProva() {
  const c = useCores();
  const p = useEstilos(folha);
  const { provaId, modalidadeId } = useLocalSearchParams<{ provaId: string; modalidadeId: string }>();
  const { armas, documentosDaArma } = useApp();

  const [prova, setProva] = useState<Prova | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [armaSelId, setArmaSelId] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  const carregar = useCallback(async () => {
    try {
      setProva(await obterProva(String(provaId)));
      setErro(null);
    } catch (e) {
      setErro(e instanceof ErroConta && e.offline ? 'Sem conexão.' : 'Prova indisponível.');
    } finally {
      setCarregando(false);
    }
  }, [provaId]);

  useFocusEffect(
    useCallback(() => {
      void carregar();
    }, [carregar])
  );

  const modalidade: Modalidade | undefined = useMemo(
    () => prova?.modalidades.find((m) => m.id === modalidadeId),
    [prova, modalidadeId]
  );

  /** Documento CRAF (com arquivo físico) da arma, se houver. */
  const crafDaArma = useCallback(
    (armaId: string) => {
      const docs = documentosDaArma(armaId);
      return docs.find((d) => d.tipo === 'CRAF' && d.arquivos.length > 0) ?? null;
    },
    [documentosDaArma]
  );

  const armaSel = armas.find((a) => a.id === armaSelId) ?? null;
  const crafSel = armaSel ? crafDaArma(armaSel.id) : null;
  const prontoParaEnviar = Boolean(armaSel && crafSel);

  async function confirmar() {
    if (!modalidade || !armaSel || !crafSel) return;
    const arquivo = crafSel.arquivos[0];
    setEnviando(true);
    try {
      const crafBase64 = await FS.readAsStringAsync(arquivo.uri, { encoding: FS.EncodingType.Base64 });
      const { invoiceUrl } = await inscrever({
        modalidadeId: modalidade.id,
        armaId: armaSel.id,
        armaEspecie: armaSel.especie,
        armaCalibre: armaSel.calibre,
        armaNumeroSerie: armaSel.numeroSerie,
        crafNumero: crafSel.numero,
        crafBase64,
        crafMime: arquivo.mime ?? 'image/jpeg',
      });
      if (invoiceUrl) {
        router.replace({ pathname: '/provas/checkout', params: { url: invoiceUrl } });
      } else {
        await avisar('Inscrição confirmada', 'Sua inscrição foi registrada. Boa prova!');
        router.back();
      }
    } catch (e) {
      const codigo = e instanceof ErroConta ? e.message : '';
      setEnviando(false);
      // Esta prova exige filiação (abrangência NACIONAL/ESPECÍFICA) e o usuário
      // não é filiado: em vez de só avisar, oferece o caminho para resolver.
      if (codigo === 'filiacao_requerida') {
        const ir = await confirmarDialogo({
          titulo: 'Prova para filiados',
          mensagem: 'Esta prova é exclusiva para filiados à liga. Quer conhecer a filiação agora?',
          rotuloConfirmar: 'Conhecer a filiação',
          rotuloCancelar: 'Agora não',
        });
        if (ir) router.push('/filiacao');
        return;
      }
      await avisar('Não foi possível inscrever', MENSAGEM_ERRO[codigo] ?? 'Tente novamente em instantes.');
    }
  }

  if (carregando) {
    return (
      <Tela voltar rolavel={false} tituloCabecalho="Inscrição">
        <View style={p.centro}>
          <ActivityIndicator color={c.primario} />
        </View>
      </Tela>
    );
  }
  if (erro || !prova || !modalidade) {
    return (
      <Tela voltar tituloCabecalho="Inscrição">
        <Vazio icone="alert-circle-outline" titulo="Indisponível" descricao={erro ?? 'Modalidade não encontrada.'} />
      </Tela>
    );
  }

  return (
    <Tela voltar tituloCabecalho="Inscrição">
      {/* Resumo do que está sendo contratado. */}
      <Cartao>
        <Text style={p.resumoProva}>{prova.nome}</Text>
        <Text style={p.resumoMod}>{modalidade.nome}</Text>
        <View style={p.resumoLinha}>
          <Ionicons name="pricetag-outline" size={14} color={c.latao} />
          <Text style={p.resumoValor}>{reais(modalidade.valorCentavos, true)}</Text>
        </View>
        <Text style={p.resumoMeta}>
          Recomendado: {ROTULO_CATEGORIA_ARMAMENTO[modalidade.categoriaArmamento]}
          {modalidade.calibresPermitidos.length > 0
            ? ` · calibres: ${modalidade.calibresPermitidos.join(', ')}`
            : ' · qualquer calibre'}
        </Text>
      </Cartao>

      {/* Aviso: a conferência do equipamento é responsabilidade do atirador. */}
      <View style={p.disclaimer}>
        <Ionicons name="warning-outline" size={18} color={c.aviso} />
        <Text style={p.disclaimerTexto}>
          Confira se a arma escolhida atende a esta modalidade
          {' ('}
          {ROTULO_CATEGORIA_ARMAMENTO[modalidade.categoriaArmamento].toLowerCase()}
          {modalidade.calibresPermitidos.length > 0
            ? `, calibres ${modalidade.calibresPermitidos.join(', ')}`
            : ''}
          {'). '}
          Equipamento ou calibre divergente do CRAF pode ser desclassificado na análise da liga.
        </Text>
      </View>

      <Secao titulo="Escolha a arma">
        {armas.length === 0 ? (
          <Vazio
            icone="browsers-outline"
            titulo="Nenhuma arma cadastrada"
            descricao="Cadastre a arma no seu acervo (com o CRAF) para poder se inscrever."
            acao={<Botao titulo="Cadastrar arma" icone="add-outline" aoTocar={() => router.push('/arma/editar')} />}
          />
        ) : (
          armas.map((a) => {
            const temCraf = Boolean(crafDaArma(a.id));
            const sel = a.id === armaSelId;
            return (
              <Pressable
                key={a.id}
                onPress={() => setArmaSelId(a.id)}
                style={({ pressed }) => [p.arma, sel && p.armaSel, pressed && { opacity: 0.85 }]}
              >
                <View style={[p.radio, sel && p.radioSel]}>
                  {sel ? <View style={p.radioDot} /> : null}
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={p.armaNome} numberOfLines={1}>
                    {a.apelido || a.modelo || 'Arma'} · {a.calibre}
                  </Text>
                  <Text style={p.armaMeta} numberOfLines={1}>
                    {a.especie ?? '—'} · nº {a.numeroSerie}
                  </Text>
                  <View style={p.crafLinha}>
                    <Ionicons
                      name={temCraf ? 'checkmark-circle' : 'alert-circle-outline'}
                      size={13}
                      color={temCraf ? c.primario : c.aviso}
                    />
                    <Text style={[p.crafTexto, { color: temCraf ? c.primario : c.aviso }]}>
                      {temCraf ? 'CRAF anexado' : 'Sem CRAF anexado'}
                    </Text>
                  </View>
                </View>
              </Pressable>
            );
          })
        )}
      </Secao>

      {/* Aviso + atalho quando a arma escolhida não tem CRAF. */}
      {armaSel && !crafSel ? (
        <Cartao estilo={{ borderColor: c.aviso }} corBorda={c.aviso}>
          <Text style={p.avisoTitulo}>Esta arma precisa do CRAF</Text>
          <Text style={p.avisoTexto}>
            A inscrição exige uma cópia do CRAF (Certificado de Registro de Arma de Fogo) para a
            auditoria da liga. Anexe o documento — em PDF ou foto — a esta arma e volte para concluir.
          </Text>
          <Pressable
            onPress={() => router.push({ pathname: '/arma/[id]', params: { id: armaSel.id } })}
            style={({ pressed }) => [p.botaoSec, pressed && { opacity: 0.8 }]}
          >
            <Ionicons name="document-attach-outline" size={16} color={c.primario} />
            <Text style={p.botaoSecTexto}>Anexar CRAF nesta arma</Text>
          </Pressable>
        </Cartao>
      ) : null}

      {/* CTA de confirmação. */}
      <Pressable
        onPress={confirmar}
        disabled={!prontoParaEnviar || enviando}
        style={({ pressed }) => [
          p.cta,
          (!prontoParaEnviar || enviando) && { opacity: 0.5 },
          pressed && { opacity: 0.85 },
        ]}
      >
        {enviando ? (
          <ActivityIndicator color={c.sobrePrimario} />
        ) : (
          <>
            <Ionicons
              name={modalidade.valorCentavos > 0 ? 'card-outline' : 'checkmark-circle-outline'}
              size={18}
              color={c.sobrePrimario}
            />
            <Text style={p.ctaTexto}>
              {modalidade.valorCentavos > 0
                ? `Confirmar e pagar ${reais(modalidade.valorCentavos)}`
                : 'Confirmar inscrição grátis'}
            </Text>
          </>
        )}
      </Pressable>
      <Text style={p.rodapeInfo}>
        {modalidade.valorCentavos > 0
          ? 'O pagamento é pela liga, via Asaas (PIX, crédito ou débito).'
          : 'Inscrição gratuita — confirmada na hora.'}
      </Text>
    </Tela>
  );
}

const folha = (c: Paleta) =>
  StyleSheet.create({
    centro: { flex: 1, alignItems: 'center', justifyContent: 'center' },
    resumoProva: { ...tipo.etiqueta, fontSize: 11, color: c.textoFraco },
    resumoMod: { ...tipo.titulo, fontSize: 18, color: c.texto, marginTop: 2 },
    resumoLinha: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: espaco.sm },
    resumoValor: { ...tipo.numero, fontSize: 18, color: c.latao },
    resumoMeta: { ...tipo.legenda, color: c.textoFraco, marginTop: 6 },

    disclaimer: {
      flexDirection: 'row',
      gap: espaco.sm,
      alignItems: 'flex-start',
      backgroundColor: c.avisoFraco,
      borderRadius: raio.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: `${c.aviso}66`,
      padding: espaco.md,
      marginTop: espaco.md,
    },
    disclaimerTexto: { ...tipo.corpoPequeno, color: c.textoMedio, flex: 1, lineHeight: 18 },

    arma: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: espaco.md,
      backgroundColor: c.superficie,
      borderRadius: raio.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.borda,
      padding: espaco.lg,
      marginBottom: espaco.sm,
    },
    armaSel: { borderColor: c.primario, backgroundColor: c.primarioFraco },
    radio: {
      width: 22,
      height: 22,
      borderRadius: 11,
      borderWidth: 2,
      borderColor: c.borda,
      alignItems: 'center',
      justifyContent: 'center',
    },
    radioSel: { borderColor: c.primario },
    radioDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: c.primario },
    armaNome: { ...tipo.corpo, fontWeight: '600', color: c.texto },
    armaMeta: { ...tipo.legenda, color: c.textoFraco, marginTop: 2 },
    crafLinha: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 5 },
    crafTexto: { ...tipo.legenda },

    avisoTitulo: { ...tipo.subtitulo, fontSize: 14, color: c.texto },
    avisoTexto: { ...tipo.corpoPequeno, color: c.textoMedio, marginTop: 6, marginBottom: espaco.md },
    botaoSec: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 6,
      alignSelf: 'flex-start',
      paddingHorizontal: espaco.lg,
      paddingVertical: 10,
      borderRadius: raio.sm,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: c.primario,
    },
    botaoSecTexto: { ...tipo.corpo, fontWeight: '600', color: c.primario },

    cta: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      backgroundColor: c.primario,
      borderRadius: raio.md,
      paddingVertical: 15,
      marginTop: espaco.xl,
    },
    ctaTexto: { ...tipo.subtitulo, fontSize: 16, fontWeight: '700', color: c.sobrePrimario },
    rodapeInfo: { ...tipo.legenda, color: c.textoFraco, textAlign: 'center', marginTop: espaco.md },
  });
