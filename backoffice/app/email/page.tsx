'use client';

// ============================================================================
// Máquina de e-mail (conversão). Espelha a página de Push: compor + segmentar +
// enviar/agendar, criar gatilhos comportamentais e acompanhar o funil de cada
// campanha (enviados → abriram → clicaram → converteram).
// ============================================================================
import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, ErroApi } from '@/lib/api';
import { dataHora } from '@/lib/formato';
import type {
  AcervoPush,
  AppVersoes,
  EmailAgendado,
  EmailCampanha,
  EmailGatilho,
  Entidade,
  EstatisticasEmail,
  PublicoPush,
} from '@/lib/tipos';
import { Protegido } from '../componentes/Protegido';

type Base = 'CONTAS' | 'TODOS' | 'USUARIO';
type Plataforma = 'IOS' | 'ANDROID';
type Aba = 'enviar' | 'agendados' | 'gatilhos' | 'historico';

const TABS: { id: Aba; rotulo: string }[] = [
  { id: 'enviar', rotulo: 'Enviar' },
  { id: 'agendados', rotulo: 'Agendados' },
  { id: 'gatilhos', rotulo: 'Gatilhos' },
  { id: 'historico', rotulo: 'Histórico' },
];

const ROTULO_BASE: Record<Base, string> = {
  CONTAS: 'Com conta',
  TODOS: 'Todas as contas',
  USUARIO: 'Um usuário',
};

const ACERVOS: { valor: AcervoPush; rotulo: string }[] = [
  { valor: 'ATIRADOR', rotulo: 'Atiradores' },
  { valor: 'CACA', rotulo: 'Caçadores' },
  { valor: 'COLECAO', rotulo: 'Colecionadores' },
  { valor: 'DEFESA_PESSOAL', rotulo: 'Defesa pessoal' },
];

const OBJETIVOS: { valor: string; rotulo: string }[] = [
  { valor: '', rotulo: 'Sem objetivo (só medir abertura/clique)' },
  { valor: 'DOC_CRIADO', rotulo: 'Cadastrar documento' },
  { valor: 'ARMA_CRIADA', rotulo: 'Cadastrar arma' },
  { valor: 'ASSINATURA_ATIVA', rotulo: 'Virar Premium (assinatura)' },
  { valor: 'TRIAL_INICIADO', rotulo: 'Iniciar trial' },
  { valor: 'FILIACAO_ATIVA', rotulo: 'Filiar à Liga' },
  { valor: 'PROCESSO_CRIADO', rotulo: 'Abrir processo (Despachante)' },
  { valor: 'ONB_CONCLUIU', rotulo: 'Concluir onboarding' },
  { valor: 'ONB_TORNAR_CAC', rotulo: 'Tornar-se CAC' },
  { valor: 'INDICACAO_CONVERTIDA', rotulo: 'Indicação convertida' },
];
const rotuloObjetivo = (v: string | null) =>
  OBJETIVOS.find((o) => o.valor === (v ?? ''))?.rotulo ?? v ?? '—';

const CONDICOES: { valor: string; rotulo: string; dica: string }[] = [
  { valor: 'SEM_DOCUMENTO', rotulo: 'Sem documento', dica: 'contas sem nenhum documento' },
  { valor: 'SEM_ARMA', rotulo: 'Sem arma', dica: 'contas sem nenhuma arma' },
  { valor: 'NAO_PREMIUM', rotulo: 'Não premium', dica: 'contas que não são premium' },
  { valor: 'INATIVO', rotulo: 'Inativo', dica: 'sem acessar há X dias' },
];
const rotuloCondicao = (v: string) => CONDICOES.find((c) => c.valor === v)?.rotulo ?? v;

// Destinos do botão (mesmos targets do push). No e-mail, as telas internas
// abrem via esquema do app (cacbrasil://) no celular; "Baixar o app" é web.
const DESTINOS: { valor: string; rotulo: string; url: string }[] = [
  { valor: 'download', rotulo: 'Baixar / abrir o app', url: 'https://www.carteiracac.com/download' },
  { valor: 'premium', rotulo: 'Premium (paywall)', url: 'cacbrasil:///premium' },
  { valor: 'acervo', rotulo: 'Acervo', url: 'cacbrasil:///(tabs)/acervo' },
  { valor: 'docs', rotulo: 'Meus documentos', url: 'cacbrasil:///pessoais' },
  { valor: 'servicos', rotulo: 'Serviços (Despachante)', url: 'cacbrasil:///(tabs)/despachante' },
  { valor: 'caca', rotulo: 'Aba de Caça', url: 'cacbrasil:///(tabs)/caca' },
  { valor: 'filiacao', rotulo: 'Filiação (Liga Brasil)', url: 'cacbrasil:///filiacao' },
  { valor: 'indicacao', rotulo: 'Indicação', url: 'cacbrasil:///indicacao' },
  { valor: 'ajustes', rotulo: 'Ajustes', url: 'cacbrasil:///mais' },
];

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
const hojeBrasilia = () => {
  const b = new Date(Date.now() - 3 * 3_600_000);
  return b.toISOString().slice(0, 10);
};
const pct = (parte: number, todo: number) => (todo > 0 ? Math.round((parte / todo) * 100) : 0);

interface Modelo {
  id: string;
  rotulo: string;
  assunto: string;
  titulo: string;
  corpo: string;
  imagemUrl: string;
  ctaTexto: string;
  ctaUrl: string;
  objetivo: string;
}

const APP_URL = 'https://www.carteiracac.com/download';

/** Biblioteca de modelos prontos (identidade Carteira CAC) — é só escolher e ajustar. */
const MODELOS: Modelo[] = [
  {
    id: 'sem-documento',
    rotulo: 'Sem documento — cadastrar CR/CRAF',
    assunto: 'Sua carteira de CAC começa aqui',
    titulo: 'Cadastre seu primeiro documento',
    corpo:
      'Olá! O Carteira CAC guarda seus documentos, armas e habitualidade de forma simples e segura — tudo no seu celular, sempre à mão.\n\n' +
      'Comece cadastrando seu CR ou CRAF e deixe os vencimentos no automático: a gente te avisa antes de qualquer prazo apertar.\n\n' +
      'É grátis para começar. Toque no botão abaixo e dê o primeiro passo.',
    imagemUrl: '',
    ctaTexto: 'Cadastrar documento',
    ctaUrl: APP_URL,
    objetivo: 'DOC_CRIADO',
  },
  {
    id: 'sem-arma',
    rotulo: 'Sem arma — cadastrar acervo',
    assunto: 'Tenha seu acervo de armas sempre à mão',
    titulo: 'Cadastre suas armas no Carteira CAC',
    corpo:
      'Registre suas armas no Carteira CAC e tenha CRAF, calibre, número de série e vencimentos organizados num só lugar.\n\n' +
      'Assim você acha tudo na hora de uma vistoria, de uma renovação ou de uma viagem — sem depender de papel.\n\n' +
      'Leva menos de um minuto para cadastrar a primeira.',
    imagemUrl: '',
    ctaTexto: 'Cadastrar arma',
    ctaUrl: APP_URL,
    objetivo: 'ARMA_CRIADA',
  },
  {
    id: 'inatividade',
    rotulo: 'Dias sem acesso — reativação',
    assunto: 'Sentimos sua falta na Carteira CAC',
    titulo: 'Que tal dar uma passada por aqui?',
    corpo:
      'Faz um tempo que você não abre o Carteira CAC. Enquanto isso, prazos de CR, CRAF e habitualidade seguem correndo.\n\n' +
      'Dá uma olhada rápida: confira seus vencimentos, registre uma habitualidade recente e deixe tudo em dia.\n\n' +
      'Estamos aqui para facilitar sua vida de CAC.',
    imagemUrl: '',
    ctaTexto: 'Abrir o app',
    ctaUrl: APP_URL,
    objetivo: '',
  },
  {
    id: 'nova-versao',
    rotulo: 'Nova versão — pedir atualização',
    assunto: 'Uma nova versão do Carteira CAC chegou',
    titulo: 'Atualize e aproveite as novidades',
    corpo:
      'Lançamos uma nova versão do Carteira CAC, com melhorias de desempenho e novidades para você cuidar do seu acervo com ainda mais facilidade.\n\n' +
      'Atualize pela loja para garantir que está com a versão mais recente e estável.\n\n' +
      'Obrigado por fazer parte da comunidade CAC.',
    imagemUrl: '',
    ctaTexto: 'Atualizar agora',
    ctaUrl: APP_URL,
    objetivo: '',
  },
  {
    id: 'filiacao-liga',
    rotulo: 'Filiação à Liga Brasil',
    assunto: 'Fique regular: filie-se à Liga Brasil',
    titulo: 'Filiação à Liga, 100% online',
    corpo:
      'Se você ainda não está filiado a um clube de tiro, dá para resolver pelo próprio Carteira CAC, de forma online e rápida.\n\n' +
      'A filiação à Liga Brasil ajuda a manter sua situação regular junto à PF — sem fila e sem burocracia.\n\n' +
      'Toque no botão e faça sua filiação agora.',
    imagemUrl: '',
    ctaTexto: 'Quero me filiar',
    ctaUrl: APP_URL,
    objetivo: 'FILIACAO_ATIVA',
  },
  {
    id: 'indicacao',
    rotulo: 'Programa de indicação',
    assunto: 'Indique e ganhe Premium no Carteira CAC',
    titulo: 'Convide quem é CAC e ganhe meses de Premium',
    corpo:
      'Conhece outros atiradores, caçadores ou colecionadores? Indique o Carteira CAC para eles.\n\n' +
      'A cada indicação que começar a usar o app, você ganha tempo de Premium — e eles também saem ganhando um acervo organizado.\n\n' +
      'Pegue seu link de indicação no app e compartilhe.',
    imagemUrl: '',
    ctaTexto: 'Indicar agora',
    ctaUrl: APP_URL,
    objetivo: 'INDICACAO_CONVERTIDA',
  },
  {
    id: 'premium',
    rotulo: 'Se tornar Premium',
    assunto: 'Desbloqueie tudo com o Premium',
    titulo: 'Leve o Carteira CAC ao máximo',
    corpo:
      'O Premium libera todos os recursos do Carteira CAC para você cuidar do seu acervo sem limites.\n\n' +
      'Experimente: comece com o período grátis e veja como fica mais fácil manter documentos, armas e habitualidade sempre em dia.\n\n' +
      'Toque no botão e ative o seu.',
    imagemUrl: '',
    ctaTexto: 'Virar Premium',
    ctaUrl: APP_URL,
    objetivo: 'ASSINATURA_ATIVA',
  },
  {
    id: 'competicao',
    rotulo: 'Divulgação de competição',
    assunto: 'Vem aí uma nova prova da Liga',
    titulo: 'Garanta sua vaga na próxima competição',
    corpo:
      'Uma nova prova está chegando! Inscreva-se pelo Carteira CAC, envie seus resultados e acompanhe o ranking direto no app.\n\n' +
      'Dispute em diferentes modalidades, na sua própria pista, e some pontos na Liga Brasil.\n\n' +
      'As vagas são limitadas — toque no botão e veja os detalhes da prova.',
    imagemUrl: '',
    ctaTexto: 'Ver a prova',
    ctaUrl: APP_URL,
    objetivo: '',
  },
];

/** Qual modelo pré-preencher para cada condição de gatilho (exceto NÃO premium). */
const MODELO_POR_CONDICAO: Record<string, string> = {
  SEM_DOCUMENTO: 'sem-documento',
  SEM_ARMA: 'sem-arma',
  INATIVO: 'inatividade',
};

// Prioridade por modelo (4=Premium grátis, 3=Reativação, 2=Documento, 1=Outros).
const PRIORIDADE_POR_MODELO: Record<string, number> = {
  premium: 4,
  inatividade: 3,
  'sem-documento': 2,
};
const PRIORIDADES: { valor: number; rotulo: string }[] = [
  { valor: 4, rotulo: 'Premium grátis (máxima)' },
  { valor: 3, rotulo: 'Voltar ao app (reativação)' },
  { valor: 2, rotulo: 'Subir documentos' },
  { valor: 1, rotulo: 'Outros' },
];

/** Template padrão ao abrir o editor (é só ajustar). */
const MODELO_PADRAO = MODELOS[0];

export default function PaginaEmail() {
  return (
    <Protegido>
      <ConteudoEmail />
    </Protegido>
  );
}

function ConteudoEmail() {
  const [aba, setAba] = useState<Aba>('enviar');

  // ---- conteúdo (compartilhado por enviar / agendar) — começa com o modelo ----
  const [assunto, setAssunto] = useState(MODELO_PADRAO.assunto);
  const [titulo, setTitulo] = useState(MODELO_PADRAO.titulo);
  const [corpo, setCorpo] = useState(MODELO_PADRAO.corpo);
  const [imagemUrl, setImagemUrl] = useState(MODELO_PADRAO.imagemUrl);
  const [ctaTexto, setCtaTexto] = useState(MODELO_PADRAO.ctaTexto);
  const [ctaUrl, setCtaUrl] = useState(MODELO_PADRAO.ctaUrl);
  const [objetivo, setObjetivo] = useState(MODELO_PADRAO.objetivo);
  const [prioridade, setPrioridade] = useState(1);

  // ---- segmentação (público) ----
  const [base, setBase] = useState<Base>('CONTAS');
  const [usuarioId, setUsuarioId] = useState('');
  const [premium, setPremium] = useState('');
  const [filiado, setFiliado] = useState('');
  const [acervos, setAcervos] = useState<AcervoPush[]>([]);
  const [plataformas, setPlataformas] = useState<Plataforma[]>([]);
  const [semArma, setSemArma] = useState(false);
  const [inativosAtivo, setInativosAtivo] = useState(false);
  const [inativosDias, setInativosDias] = useState(30);
  const [entidades, setEntidades] = useState<Entidade[]>([]);
  const [entidadeAtiva, setEntidadeAtiva] = useState(false);
  const [entidadeId, setEntidadeId] = useState('');
  const [excluirAtivo, setExcluirAtivo] = useState(false);
  const [excluirIds, setExcluirIds] = useState<string[]>([]);
  const [versoes, setVersoes] = useState<AppVersoes | null>(null);
  const [soDesatualizados, setSoDesatualizados] = useState(false);
  const [versaoIgualAtivo, setVersaoIgualAtivo] = useState(false);
  const [versaoIgual, setVersaoIgual] = useState('');
  const [versaoMinAtivo, setVersaoMinAtivo] = useState(false);
  const [versaoMin, setVersaoMin] = useState('');

  // ---- agendamento ----
  const [agendar, setAgendar] = useState(false);
  const [editandoAgendado, setEditandoAgendado] = useState<string | null>(null);
  const [horario, setHorario] = useState('09:00');
  const [diasSemana, setDiasSemana] = useState<number[]>([1, 2, 3, 4, 5]);
  const [inicioEm, setInicioEm] = useState(hojeBrasilia());
  const [fimEm, setFimEm] = useState('');

  // ---- feedback ----
  const [previa, setPrevia] = useState<{ resumo: string; total: number } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  // ---- listas ----
  const [agendamentos, setAgendamentos] = useState<EmailAgendado[]>([]);
  const [gatilhos, setGatilhos] = useState<EmailGatilho[]>([]);
  const [campanhas, setCampanhas] = useState<EmailCampanha[]>([]);
  const [funil, setFunil] = useState<Record<string, EstatisticasEmail>>({});

  // ---- gatilho (form próprio) ----
  const [gNome, setGNome] = useState('');
  const [gCondicao, setGCondicao] = useState('SEM_DOCUMENTO');
  const [gApos, setGApos] = useState(2);
  const [editandoGatilho, setEditandoGatilho] = useState<string | null>(null);

  const publico = useMemo((): PublicoPush => {
    const p: PublicoPush = { base };
    if (base === 'USUARIO') p.usuarioId = usuarioId.trim();
    if (plataformas.length) p.plataformas = plataformas;
    if (semArma) p.semArma = true;
    if (inativosAtivo) p.inativosDias = inativosDias;
    if (premium) p.premium = premium as PublicoPush['premium'];
    if (filiado) p.filiado = filiado as PublicoPush['filiado'];
    if (acervos.length) p.acervos = acervos;
    if (entidadeAtiva && entidadeId) p.entidadeId = entidadeId;
    if (excluirAtivo && excluirIds.length) p.excluirEntidadeIds = excluirIds;
    if (soDesatualizados && versoes?.latest) p.versaoMenorQue = versoes.latest;
    if (versaoIgualAtivo && versaoIgual) p.versaoIgual = versaoIgual;
    if (versaoMinAtivo && versaoMin) p.versaoMaiorOuIgual = versaoMin;
    return p;
  }, [
    base,
    usuarioId,
    plataformas,
    semArma,
    inativosAtivo,
    inativosDias,
    premium,
    filiado,
    acervos,
    entidadeAtiva,
    entidadeId,
    excluirAtivo,
    excluirIds,
    soDesatualizados,
    versaoIgualAtivo,
    versaoIgual,
    versaoMinAtivo,
    versaoMin,
    versoes,
  ]);

  // Carrega entidades (filtros de entidade) e distribuição de versões do app.
  useEffect(() => {
    api<{ entidades: Entidade[] }>('/api/admin/entidades')
      .then((r) => setEntidades(r.entidades))
      .catch(() => {});
    api<AppVersoes>('/api/admin/app-versoes')
      .then(setVersoes)
      .catch(() => {});
  }, []);

  const conteudoBody = () => ({
    assunto: assunto.trim(),
    titulo: titulo.trim(),
    corpo: corpo.trim(),
    imagemUrl: imagemUrl.trim() || null,
    ctaTexto: ctaTexto.trim() || null,
    ctaUrl: ctaUrl.trim() || null,
    objetivo: objetivo || null,
    prioridade,
  });

  const toggle = <T,>(arr: T[], v: T, set: (x: T[]) => void) =>
    set(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

  const carregarAgendados = useCallback(async () => {
    const r = await api<{ agendamentos: EmailAgendado[] }>('/api/admin/email-agendado');
    setAgendamentos(r.agendamentos);
  }, []);
  const carregarGatilhos = useCallback(async () => {
    const r = await api<{ gatilhos: EmailGatilho[] }>('/api/admin/email-gatilho');
    setGatilhos(r.gatilhos);
  }, []);
  const carregarCampanhas = useCallback(async () => {
    const r = await api<{ campanhas: EmailCampanha[] }>('/api/admin/email?limite=50');
    setCampanhas(r.campanhas);
  }, []);

  useEffect(() => {
    if (aba === 'agendados') carregarAgendados().catch(() => {});
    if (aba === 'gatilhos') carregarGatilhos().catch(() => {});
    if (aba === 'historico') carregarCampanhas().catch(() => {});
  }, [aba, carregarAgendados, carregarGatilhos, carregarCampanhas]);

  function limparConteudo() {
    setAssunto('');
    setTitulo('');
    setCorpo('');
    setImagemUrl('');
    setCtaTexto('');
    setCtaUrl('');
    setObjetivo('');
  }

  function aplicarModelo(m: Modelo) {
    setAssunto(m.assunto);
    setTitulo(m.titulo);
    setCorpo(m.corpo);
    setImagemUrl(m.imagemUrl);
    setCtaTexto(m.ctaTexto);
    setCtaUrl(m.ctaUrl);
    setObjetivo(m.objetivo);
    setPrioridade(PRIORIDADE_POR_MODELO[m.id] ?? 1); // prioridade sugerida pelo conteúdo
  }

  function restaurarModelo() {
    aplicarModelo(MODELO_PADRAO);
  }

  async function verPrevia() {
    setMsg(null);
    setPrevia(null);
    try {
      const r = await api<{ resumo: string; totalDestinatarios: number }>(
        '/api/admin/email/previa',
        { metodo: 'POST', corpo: { publico } }
      );
      setPrevia({ resumo: r.resumo, total: r.totalDestinatarios });
    } catch (e) {
      setMsg({ tipo: 'erro', texto: e instanceof ErroApi ? e.message : 'Falha na prévia' });
    }
  }

  async function enviar() {
    if (!assunto.trim() || !titulo.trim() || !corpo.trim()) {
      setMsg({ tipo: 'erro', texto: 'Preencha assunto, título e mensagem.' });
      return;
    }
    if (!previa) {
      await verPrevia();
      return;
    }
    if (!confirm(`Enviar para ${previa.total} destinatário(s)?\n${previa.resumo}`)) return;
    setOcupado(true);
    setMsg(null);
    try {
      const idemp = (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`).slice(
        0,
        40
      );
      const r = await api<{ totalDestinatarios: number; duplicado?: boolean }>('/api/admin/email', {
        metodo: 'POST',
        corpo: { ...conteudoBody(), publico, idempotencia: idemp },
      });
      setMsg({
        tipo: 'ok',
        texto: r.duplicado
          ? 'Esse envio já havia sido disparado.'
          : `Campanha criada: ${r.totalDestinatarios} e-mail(s) na fila (enviados aos poucos).`,
      });
      setPrevia(null);
    } catch (e) {
      setMsg({ tipo: 'erro', texto: e instanceof ErroApi ? e.message : 'Falha ao enviar' });
    } finally {
      setOcupado(false);
    }
  }

  async function salvarAgendado() {
    if (!assunto.trim() || !titulo.trim() || !corpo.trim()) {
      setMsg({ tipo: 'erro', texto: 'Preencha assunto, título e mensagem.' });
      return;
    }
    if (!diasSemana.length) {
      setMsg({ tipo: 'erro', texto: 'Escolha ao menos um dia da semana.' });
      return;
    }
    setOcupado(true);
    setMsg(null);
    try {
      const corpoReq = {
        ...conteudoBody(),
        publico,
        horario,
        diasSemana,
        inicioEm,
        fimEm: fimEm || null,
      };
      if (editandoAgendado) {
        await api(`/api/admin/email-agendado/${editandoAgendado}`, { metodo: 'PATCH', corpo: corpoReq });
      } else {
        await api('/api/admin/email-agendado', { metodo: 'POST', corpo: corpoReq });
      }
      setMsg({ tipo: 'ok', texto: 'Agendamento salvo.' });
      setAgendar(false);
      setEditandoAgendado(null);
      limparConteudo();
      await carregarAgendados();
      setAba('agendados');
    } catch (e) {
      setMsg({ tipo: 'erro', texto: e instanceof ErroApi ? e.message : 'Falha ao salvar' });
    } finally {
      setOcupado(false);
    }
  }

  /** Reconstrói a segmentação (inverso do useMemo `publico`) a partir de um alvo salvo. */
  function aplicarPublico(pub: PublicoPush) {
    setBase((pub.base === 'ANONIMOS' ? 'CONTAS' : pub.base) as Base);
    setUsuarioId(pub.usuarioId ?? '');
    setPremium(pub.premium ?? '');
    setFiliado(pub.filiado ?? '');
    setAcervos(pub.acervos ?? []);
    setPlataformas(pub.plataformas ?? []);
    setSemArma(!!pub.semArma);
    setInativosAtivo(!!pub.inativosDias);
    setInativosDias(pub.inativosDias ?? 30);
    setEntidadeAtiva(!!pub.entidadeId);
    setEntidadeId(pub.entidadeId ?? '');
    setExcluirAtivo(!!pub.excluirEntidadeIds?.length);
    setExcluirIds(pub.excluirEntidadeIds ?? []);
    setSoDesatualizados(!!pub.versaoMenorQue);
    setVersaoIgualAtivo(!!pub.versaoIgual);
    setVersaoIgual(pub.versaoIgual ?? '');
    setVersaoMinAtivo(!!pub.versaoMaiorOuIgual);
    setVersaoMin(pub.versaoMaiorOuIgual ?? '');
  }

  function editarAgendado(a: EmailAgendado) {
    setAssunto(a.assunto);
    setTitulo(a.titulo);
    setCorpo(a.corpo);
    setImagemUrl(a.imagemUrl ?? '');
    setCtaTexto(a.ctaTexto ?? '');
    setCtaUrl(a.ctaUrl ?? '');
    setObjetivo(a.objetivo ?? '');
    setPrioridade(a.prioridade ?? 2);
    aplicarPublico(a.publico);
    setHorario(a.horario);
    setDiasSemana(a.diasSemana);
    setInicioEm(a.inicioEm ?? hojeBrasilia());
    setFimEm(a.fimEm ?? '');
    setEditandoAgendado(a.id);
    setAgendar(true);
    setAba('enviar');
  }

  /**
   * "Copiar campanha": traz uma campanha do histórico para o formulário como um
   * NOVO envio (não edição), com o mesmo conteúdo, prioridade e público — o admin
   * ajusta o que quiser e reenvia ou agenda. Campanhas antigas não guardam o
   * público: nesses casos, só o conteúdo é copiado.
   */
  function copiarCampanha(c: EmailCampanha) {
    setAssunto(c.assunto);
    setTitulo(c.titulo);
    setCorpo(c.corpo);
    setImagemUrl(c.imagemUrl ?? '');
    setCtaTexto(c.ctaTexto ?? '');
    setCtaUrl(c.ctaUrl ?? '');
    setObjetivo(c.objetivo ?? '');
    setPrioridade(c.prioridade ?? 1);
    if (c.publico) aplicarPublico(c.publico);
    setEditandoAgendado(null);
    setAgendar(false);
    setPrevia(null);
    setMsg(null);
    setAba('enviar');
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function alternarAgendado(a: EmailAgendado) {
    await api(`/api/admin/email-agendado/${a.id}`, { metodo: 'PATCH', corpo: { ativo: !a.ativo } });
    await carregarAgendados();
  }
  async function excluirAgendado(id: string) {
    if (!confirm('Excluir este agendamento?')) return;
    await api(`/api/admin/email-agendado/${id}`, { metodo: 'DELETE' });
    await carregarAgendados();
  }

  async function salvarGatilho() {
    if (!gNome.trim() || !assunto.trim() || !titulo.trim() || !corpo.trim()) {
      setMsg({ tipo: 'erro', texto: 'Preencha nome, assunto, título e mensagem do gatilho.' });
      return;
    }
    setOcupado(true);
    setMsg(null);
    try {
      const corpoReq = { nome: gNome.trim(), condicao: gCondicao, aposDias: gApos, ...conteudoBody() };
      if (editandoGatilho) {
        await api(`/api/admin/email-gatilho/${editandoGatilho}`, { metodo: 'PATCH', corpo: corpoReq });
      } else {
        await api('/api/admin/email-gatilho', { metodo: 'POST', corpo: corpoReq });
      }
      setMsg({ tipo: 'ok', texto: 'Gatilho salvo.' });
      setEditandoGatilho(null);
      setGNome('');
      limparConteudo();
      await carregarGatilhos();
    } catch (e) {
      setMsg({ tipo: 'erro', texto: e instanceof ErroApi ? e.message : 'Falha ao salvar gatilho' });
    } finally {
      setOcupado(false);
    }
  }

  function editarGatilho(g: EmailGatilho) {
    setGNome(g.nome);
    setGCondicao(g.condicao);
    setGApos(g.aposDias);
    setAssunto(g.assunto);
    setTitulo(g.titulo);
    setCorpo(g.corpo);
    setImagemUrl(g.imagemUrl ?? '');
    setCtaTexto(g.ctaTexto ?? '');
    setCtaUrl(g.ctaUrl ?? '');
    setObjetivo(g.objetivo ?? '');
    setPrioridade(g.prioridade ?? 2);
    setEditandoGatilho(g.id);
  }
  async function alternarGatilho(g: EmailGatilho) {
    await api(`/api/admin/email-gatilho/${g.id}`, { metodo: 'PATCH', corpo: { ativo: !g.ativo } });
    await carregarGatilhos();
  }
  async function excluirGatilho(id: string) {
    if (!confirm('Excluir este gatilho? O histórico de quem já recebeu é mantido.')) return;
    await api(`/api/admin/email-gatilho/${id}`, { metodo: 'DELETE' });
    await carregarGatilhos();
  }

  async function verFunil(id: string) {
    if (funil[id]) {
      setFunil((f) => {
        const n = { ...f };
        delete n[id];
        return n;
      });
      return;
    }
    const r = await api<{ estatisticas: EstatisticasEmail }>(`/api/admin/email/${id}`);
    setFunil((f) => ({ ...f, [id]: r.estatisticas }));
  }

  // ---------------------------------------------------------------- render
  const editorConteudo = (
    <>
      <div className="campo">
        <label>Começar de um modelo pronto</label>
        <select
          value=""
          onChange={(e) => {
            const m = MODELOS.find((x) => x.id === e.target.value);
            if (m) aplicarModelo(m);
          }}
        >
          <option value="">Escolher um modelo…</option>
          {MODELOS.map((m) => (
            <option key={m.id} value={m.id}>
              {m.rotulo}
            </option>
          ))}
        </select>
      </div>
      <div className="campo">
        <label>Assunto do e-mail *</label>
        <input value={assunto} onChange={(e) => setAssunto(e.target.value)} maxLength={160} />
      </div>
      <div className="campo">
        <label>Título (dentro do e-mail) *</label>
        <input value={titulo} onChange={(e) => setTitulo(e.target.value)} maxLength={160} />
      </div>
      <div className="campo">
        <label>Mensagem *</label>
        <textarea
          value={corpo}
          onChange={(e) => setCorpo(e.target.value)}
          maxLength={5000}
          placeholder="Escreva a mensagem. Linhas em branco viram parágrafos."
        />
      </div>
      <div className="campo">
        <label>Imagem de topo (URL) — opcional</label>
        <input
          value={imagemUrl}
          onChange={(e) => setImagemUrl(e.target.value)}
          placeholder="https://…/imagem.jpg"
        />
      </div>
      <div className="grade" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
        <div className="campo">
          <label>Texto do botão — opcional</label>
          <input value={ctaTexto} onChange={(e) => setCtaTexto(e.target.value)} maxLength={60} placeholder="Abrir o app" />
        </div>
        <div className="campo">
          <label>Destino do botão</label>
          <select
            value={DESTINOS.find((d) => d.url === ctaUrl)?.valor ?? ''}
            onChange={(e) => {
              const d = DESTINOS.find((x) => x.valor === e.target.value);
              setCtaUrl(d ? d.url : '');
            }}
          >
            {DESTINOS.map((d) => (
              <option key={d.valor} value={d.valor}>
                {d.rotulo}
              </option>
            ))}
            <option value="">Link personalizado…</option>
          </select>
        </div>
      </div>
      <div className="campo">
        <label>Link do botão (ou personalizado)</label>
        <input
          value={ctaUrl}
          onChange={(e) => setCtaUrl(e.target.value)}
          placeholder="https://www.carteiracac.com/download"
        />
        <p className="subtitulo" style={{ margin: '6px 0 0' }}>
          Telas internas (Premium, Acervo…) abrem o app no celular; no computador, use um link web.
        </p>
      </div>
      <div className="campo">
        <label>Objetivo de conversão (o que queremos que o usuário faça)</label>
        <select value={objetivo} onChange={(e) => setObjetivo(e.target.value)}>
          {OBJETIVOS.map((o) => (
            <option key={o.valor} value={o.valor}>
              {o.rotulo}
            </option>
          ))}
        </select>
      </div>
      <div className="campo">
        <label>Prioridade (anti-flood)</label>
        <select value={prioridade} onChange={(e) => setPrioridade(Number(e.target.value))}>
          {PRIORIDADES.map((p) => (
            <option key={p.valor} value={p.valor}>
              {p.rotulo}
            </option>
          ))}
        </select>
        <p className="subtitulo" style={{ margin: '6px 0 0' }}>
          Ordem quando a pessoa bate o teto do dia: Premium grátis &gt; Reativação &gt; Documentos &gt;
          Outros. A de maior prioridade sai; as outras esperam o próximo dia (nada é descartado).
        </p>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '4px 0 10px' }}>
        <label style={{ margin: 0 }}>Pré-visualização</label>
        <button type="button" className="secundario pequeno" onClick={restaurarModelo}>
          Restaurar modelo
        </button>
      </div>
      <PreviaEmail titulo={titulo} corpo={corpo} imagemUrl={imagemUrl} ctaTexto={ctaTexto} />
    </>
  );

  const editorPublico = (
    <>
      <div className="campo">
        <label>Quem recebe</label>
        <div className="radio-linha">
          {(Object.keys(ROTULO_BASE) as Base[]).map((b) => (
            <button
              key={b}
              type="button"
              className={base === b ? '' : 'secundario'}
              onClick={() => setBase(b)}
            >
              {ROTULO_BASE[b]}
            </button>
          ))}
        </div>
      </div>
      {base === 'USUARIO' && (
        <div className="campo">
          <label>ID do usuário</label>
          <input value={usuarioId} onChange={(e) => setUsuarioId(e.target.value)} />
        </div>
      )}
      {base !== 'USUARIO' && (
        <div className="filtros" style={{ display: 'grid', gap: 12 }}>
          <div className="campo">
            <label>Premium</label>
            <select value={premium} onChange={(e) => setPremium(e.target.value)}>
              <option value="">Qualquer</option>
              <option value="PREMIUM">É premium</option>
              <option value="NAO_PREMIUM">Não é premium</option>
              <option value="PREMIUM_GRATUITO">Premium gratuito (cupom)</option>
              <option value="NUNCA_PREMIUM">Nunca foi premium</option>
            </select>
          </div>
          <div className="campo">
            <label>Liga</label>
            <select value={filiado} onChange={(e) => setFiliado(e.target.value)}>
              <option value="">Qualquer</option>
              <option value="SIM">Filiado</option>
              <option value="NAO">Não filiado</option>
            </select>
          </div>
          <div className="campo">
            <label>Acervos (qualquer um dos marcados)</label>
            <div className="radio-linha">
              {ACERVOS.map((a) => (
                <button
                  key={a.valor}
                  type="button"
                  className={acervos.includes(a.valor) ? '' : 'secundario'}
                  onClick={() => toggle(acervos, a.valor, setAcervos)}
                >
                  {a.rotulo}
                </button>
              ))}
            </div>
          </div>
          <div className="campo">
            <label>Plataforma</label>
            <div className="radio-linha">
              {(['IOS', 'ANDROID'] as Plataforma[]).map((p) => (
                <button
                  key={p}
                  type="button"
                  className={plataformas.includes(p) ? '' : 'secundario'}
                  onClick={() => toggle(plataformas, p, setPlataformas)}
                >
                  {p === 'IOS' ? 'iOS' : 'Android'}
                </button>
              ))}
            </div>
          </div>
          <div className="campo">
            <label className="radio-opcao" style={{ marginBottom: 6 }}>
              <input
                type="checkbox"
                checked={entidadeAtiva}
                onChange={(e) => setEntidadeAtiva(e.target.checked)}
              />{' '}
              De uma entidade específica
            </label>
            {entidadeAtiva && (
              <select value={entidadeId} onChange={(e) => setEntidadeId(e.target.value)}>
                <option value="">Escolha a entidade…</option>
                {entidades.map((en) => (
                  <option key={en.id} value={en.id}>
                    {en.nome}
                  </option>
                ))}
              </select>
            )}
          </div>
          <div className="campo">
            <label className="radio-opcao" style={{ marginBottom: 6 }}>
              <input
                type="checkbox"
                checked={excluirAtivo}
                onChange={(e) => setExcluirAtivo(e.target.checked)}
              />{' '}
              Excluir entidades (não enviar a vínculos destas)
            </label>
            {excluirAtivo && (
              <div className="radio-linha" style={{ flexWrap: 'wrap' }}>
                {entidades.map((en) => (
                  <button
                    key={en.id}
                    type="button"
                    className={excluirIds.includes(en.id) ? '' : 'secundario'}
                    onClick={() => toggle(excluirIds, en.id, setExcluirIds)}
                  >
                    {en.nome}
                  </button>
                ))}
              </div>
            )}
          </div>
          <label className="radio-opcao">
            <input type="checkbox" checked={semArma} onChange={(e) => setSemArma(e.target.checked)} /> Sem
            nenhuma arma
          </label>
          <label className="radio-opcao">
            <input
              type="checkbox"
              checked={inativosAtivo}
              onChange={(e) => setInativosAtivo(e.target.checked)}
            />{' '}
            Inativos há
            <input
              type="number"
              value={inativosDias}
              min={1}
              onChange={(e) => setInativosDias(Number(e.target.value) || 1)}
              style={{ width: 70, margin: '0 6px', display: 'inline-block' }}
            />
            dias
          </label>
          <label className="radio-opcao" style={versoes?.latest ? undefined : { opacity: 0.6 }}>
            <input
              type="checkbox"
              checked={soDesatualizados}
              disabled={!versoes?.latest}
              onChange={(e) => setSoDesatualizados(e.target.checked)}
            />{' '}
            Desatualizados {versoes?.latest ? `(versão < ${versoes.latest})` : '(sem dados de versão)'}
          </label>
          <div className="campo">
            <label
              className="radio-opcao"
              style={versoes?.versoes?.length ? { marginBottom: 6 } : { marginBottom: 6, opacity: 0.6 }}
            >
              <input
                type="checkbox"
                checked={versaoIgualAtivo}
                disabled={!versoes?.versoes?.length}
                onChange={(e) => setVersaoIgualAtivo(e.target.checked)}
              />{' '}
              Somente uma versão específica
            </label>
            {versaoIgualAtivo && (
              <select value={versaoIgual} onChange={(e) => setVersaoIgual(e.target.value)}>
                <option value="">Escolha a versão…</option>
                {versoes?.versoes
                  ?.filter((v) => v.versao)
                  .map((v) => (
                    <option key={v.versao} value={v.versao!}>
                      {v.versao} ({v.usuarios})
                    </option>
                  ))}
              </select>
            )}
          </div>
          <div className="campo">
            <label
              className="radio-opcao"
              style={versoes?.versoes?.length ? { marginBottom: 6 } : { marginBottom: 6, opacity: 0.6 }}
            >
              <input
                type="checkbox"
                checked={versaoMinAtivo}
                disabled={!versoes?.versoes?.length}
                onChange={(e) => setVersaoMinAtivo(e.target.checked)}
              />{' '}
              Dessa versão pra cima
            </label>
            {versaoMinAtivo && (
              <select value={versaoMin} onChange={(e) => setVersaoMin(e.target.value)}>
                <option value="">Escolha a versão mínima…</option>
                {versoes?.versoes
                  ?.filter((v) => v.versao)
                  .map((v) => (
                    <option key={v.versao} value={v.versao!}>
                      {v.versao} e acima
                    </option>
                  ))}
              </select>
            )}
          </div>
        </div>
      )}
      <p className="subtitulo" style={{ marginTop: 10 }}>
        Só recebem contas com e-mail verificado e que não descadastraram.
      </p>
    </>
  );

  return (
    <div className="conteudo">
      <div className="cabeca-secao">
        <h1>E-mail</h1>
      </div>
      <p className="subtitulo">
        Campanhas de conversão por e-mail — envio manual, agendado ou por gatilho, com medição de
        abertura, clique e conversão.
      </p>

      <div className="radio-linha" style={{ marginBottom: 20 }}>
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            className={aba === t.id ? '' : 'secundario'}
            onClick={() => {
              setAba(t.id);
              setMsg(null);
            }}
          >
            {t.rotulo}
          </button>
        ))}
      </div>

      {msg && <p className={msg.tipo === 'ok' ? 'resultado-ok' : 'erro'}>{msg.texto}</p>}

      {/* -------------------------------------------------- ENVIAR / AGENDAR */}
      {aba === 'enviar' && (
        <div className="cartao">
          {editorConteudo}
          <hr style={{ border: 0, borderTop: '1px solid var(--borda)', margin: '18px 0' }} />
          {editorPublico}

          <label className="radio-opcao" style={{ marginTop: 10 }}>
            <input type="checkbox" checked={agendar} onChange={(e) => setAgendar(e.target.checked)} />{' '}
            Agendar (repetir no horário de Brasília) em vez de enviar agora
          </label>

          {agendar && (
            <div className="filtros" style={{ display: 'grid', gap: 12, marginTop: 8 }}>
              <div className="campo">
                <label>Horário (Brasília)</label>
                <input type="time" value={horario} onChange={(e) => setHorario(e.target.value)} />
              </div>
              <div className="campo">
                <label>Dias da semana</label>
                <div className="radio-linha">
                  {DIAS.map((d, i) => (
                    <button
                      key={i}
                      type="button"
                      className={diasSemana.includes(i) ? '' : 'secundario'}
                      onClick={() => toggle(diasSemana, i, setDiasSemana)}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
              <div className="grade" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div className="campo">
                  <label>Início</label>
                  <input type="date" value={inicioEm} onChange={(e) => setInicioEm(e.target.value)} />
                </div>
                <div className="campo">
                  <label>Fim (opcional)</label>
                  <input type="date" value={fimEm} onChange={(e) => setFimEm(e.target.value)} />
                </div>
              </div>
            </div>
          )}

          <div className="linha-acoes" style={{ marginTop: 16, display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            {!agendar && (
              <>
                <button type="button" className="secundario" onClick={verPrevia} disabled={ocupado}>
                  Ver quem recebe
                </button>
                <button type="button" onClick={enviar} disabled={ocupado}>
                  {previa ? `Enviar para ${previa.total}` : 'Enviar'}
                </button>
              </>
            )}
            {agendar && (
              <button type="button" onClick={salvarAgendado} disabled={ocupado}>
                {editandoAgendado ? 'Salvar agendamento' : 'Criar agendamento'}
              </button>
            )}
            {(editandoAgendado || assunto) && (
              <button
                type="button"
                className="secundario pequeno"
                onClick={() => {
                  limparConteudo();
                  setEditandoAgendado(null);
                  setAgendar(false);
                  setPrevia(null);
                }}
              >
                Limpar
              </button>
            )}
          </div>
          {previa && !agendar && (
            <p className="ajuda-previa" style={{ marginTop: 10 }}>
              {previa.total} destinatário(s) · {previa.resumo}
            </p>
          )}
        </div>
      )}

      {/* -------------------------------------------------------- AGENDADOS */}
      {aba === 'agendados' && (
        <div className="cartao">
          {!agendamentos.length && <p className="vazio">Nenhum agendamento ainda.</p>}
          {agendamentos.map((a) => (
            <div key={a.id} className="doc-linha" style={{ display: 'block', padding: '12px 0', borderBottom: '1px solid var(--borda)' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <div>
                  <strong>{a.assunto}</strong>{' '}
                  <span className={a.ativo ? 'etiqueta ok' : 'etiqueta inativo'}>
                    {a.ativo ? 'ativo' : 'pausado'}
                  </span>
                  <div className="doc-sub">
                    {a.horario} · {a.diasSemana.map((d) => DIAS[d]).join(', ')} · {a.resumoPublico}
                  </div>
                  <div className="doc-sub">
                    Objetivo: {rotuloObjetivo(a.objetivo)}
                    {a.ultimaExecucaoResumo ? ` · última: ${a.ultimaExecucaoResumo}` : ''}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                  <button className="secundario pequeno" onClick={() => editarAgendado(a)}>
                    Editar
                  </button>
                  <button className="secundario pequeno" onClick={() => alternarAgendado(a)}>
                    {a.ativo ? 'Pausar' : 'Ativar'}
                  </button>
                  <button className="perigo pequeno" onClick={() => excluirAgendado(a.id)}>
                    Excluir
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* --------------------------------------------------------- GATILHOS */}
      {aba === 'gatilhos' && (
        <>
          <div className="cartao" style={{ marginBottom: 16 }}>
            <h3 style={{ marginTop: 0 }}>{editandoGatilho ? 'Editar gatilho' : 'Novo gatilho'}</h3>
            <div className="campo">
              <label>Nome do gatilho</label>
              <input value={gNome} onChange={(e) => setGNome(e.target.value)} maxLength={80} placeholder="Ex.: Lembrete de cadastrar CR" />
            </div>
            <div className="grade" style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12 }}>
              <div className="campo">
                <label>Condição</label>
                <select
                  value={gCondicao}
                  onChange={(e) => {
                    const c = e.target.value;
                    setGCondicao(c);
                    // Preenche com o modelo da condição (exceto "não premium").
                    const m = MODELOS.find((x) => x.id === MODELO_POR_CONDICAO[c]);
                    if (m) aplicarModelo(m);
                  }}
                >
                  {CONDICOES.map((c) => (
                    <option key={c.valor} value={c.valor}>
                      {c.rotulo} — {c.dica}
                    </option>
                  ))}
                </select>
              </div>
              <div className="campo">
                <label>Após (dias)</label>
                <input type="number" min={0} value={gApos} onChange={(e) => setGApos(Number(e.target.value) || 0)} />
              </div>
            </div>
            <p className="subtitulo">
              Enviado uma única vez a cada conta que passar a satisfazer a condição. Dedupe garantido.
            </p>
            <hr style={{ border: 0, borderTop: '1px solid var(--borda)', margin: '14px 0' }} />
            {editorConteudo}
            <div className="linha-acoes" style={{ marginTop: 14, display: 'flex', gap: 10 }}>
              <button type="button" onClick={salvarGatilho} disabled={ocupado}>
                {editandoGatilho ? 'Salvar gatilho' : 'Criar gatilho'}
              </button>
              {editandoGatilho && (
                <button
                  type="button"
                  className="secundario pequeno"
                  onClick={() => {
                    setEditandoGatilho(null);
                    setGNome('');
                    limparConteudo();
                  }}
                >
                  Cancelar edição
                </button>
              )}
            </div>
          </div>
          <div className="cartao">
            {!gatilhos.length && <p className="vazio">Nenhum gatilho ainda.</p>}
            {gatilhos.map((g) => (
              <div key={g.id} style={{ padding: '12px 0', borderBottom: '1px solid var(--borda)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <strong>{g.nome}</strong>{' '}
                    <span className={g.ativo ? 'etiqueta ok' : 'etiqueta inativo'}>
                      {g.ativo ? 'ativo' : 'pausado'}
                    </span>
                    <div className="doc-sub">
                      {rotuloCondicao(g.condicao)} · após {g.aposDias} dia(s) · objetivo:{' '}
                      {rotuloObjetivo(g.objetivo)}
                    </div>
                    <div className="doc-sub">Já enviado a {g.totalEnviados ?? 0} conta(s)</div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <button className="secundario pequeno" onClick={() => editarGatilho(g)}>
                      Editar
                    </button>
                    <button className="secundario pequeno" onClick={() => alternarGatilho(g)}>
                      {g.ativo ? 'Pausar' : 'Ativar'}
                    </button>
                    <button className="perigo pequeno" onClick={() => excluirGatilho(g.id)}>
                      Excluir
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </>
      )}

      {/* -------------------------------------------------------- HISTÓRICO */}
      {aba === 'historico' && (
        <div className="cartao">
          {!campanhas.length && <p className="vazio">Nenhuma campanha enviada ainda.</p>}
          {campanhas.map((c) => {
            const f = funil[c.id];
            return (
              <div key={c.id} style={{ padding: '12px 0', borderBottom: '1px solid var(--borda)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                  <div>
                    <strong>{c.assunto}</strong>{' '}
                    <span className="etiqueta">{c.origem.toLowerCase()}</span>
                    <div className="doc-sub">
                      {dataHora(c.criadoEm)} · {c.alvoResumo ?? '—'} · objetivo:{' '}
                      {rotuloObjetivo(c.objetivo)}
                    </div>
                    <div className="doc-sub">
                      {c.totalEnviados}/{c.totalDestinatarios} enviados
                      {c.totalFalhas ? ` · ${c.totalFalhas} falha(s)` : ''}
                    </div>
                  </div>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <button
                      className="secundario pequeno"
                      onClick={() => copiarCampanha(c)}
                      title="Abrir no formulário com o mesmo conteúdo e público para reenviar ou reagendar"
                    >
                      Copiar campanha
                    </button>
                    <button className="secundario pequeno" onClick={() => verFunil(c.id)}>
                      {f ? 'Fechar funil' : 'Ver funil'}
                    </button>
                  </div>
                </div>
                {f && (
                  <div
                    className="grade"
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(110px, 1fr))',
                      gap: 10,
                      marginTop: 12,
                    }}
                  >
                    <Metrica rotulo="Enviados" valor={f.enviados} sub={f.pendentes ? `${f.pendentes} na fila` : undefined} />
                    {f.suprimidos > 0 && (
                      <Metrica rotulo="Suprimidos" valor={f.suprimidos} sub="teto/duplicado" />
                    )}
                    <Metrica rotulo="Abriram" valor={f.abriram} sub={`${pct(f.abriram, f.enviados)}%`} />
                    <Metrica rotulo="Clicaram" valor={f.clicaram} sub={`${pct(f.clicaram, f.enviados)}%`} />
                    {f.objetivo && (
                      <Metrica
                        rotulo="Converteram"
                        valor={f.converteram}
                        sub={`${pct(f.converteram, f.enviados)}%`}
                      />
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Prévia visual do e-mail, espelhando o template de marketing (identidade CAC). */
function PreviaEmail({
  titulo,
  corpo,
  imagemUrl,
  ctaTexto,
}: {
  titulo: string;
  corpo: string;
  imagemUrl: string;
  ctaTexto: string;
}) {
  const C = {
    grafite: '#101310',
    superficie: '#171B16',
    borda: '#2A3027',
    oliva: '#93AD65',
    latao: '#C9A227',
    texto: '#E7EAE1',
    textoMedio: '#A9B09E',
    textoFraco: '#79806F',
  };
  const paragrafos = corpo.split(/\n{2,}/).filter((p) => p.trim());
  return (
    <div style={{ background: C.grafite, padding: '24px 16px', borderRadius: 12, border: `1px solid ${C.borda}` }}>
      <div
        style={{
          maxWidth: 440,
          margin: '0 auto',
          background: C.superficie,
          border: `1px solid ${C.borda}`,
          borderRadius: 18,
          overflow: 'hidden',
          fontFamily: '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Arial,sans-serif',
        }}
      >
        <div style={{ padding: '26px 28px 18px', textAlign: 'center' }}>
          <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: 3, textTransform: 'uppercase', color: C.oliva }}>
            Carteira CAC
          </div>
          <div style={{ height: 2, width: 40, background: C.latao, margin: '12px auto 0', borderRadius: 2 }} />
        </div>
        {imagemUrl.trim() && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={imagemUrl} alt="" style={{ display: 'block', width: '100%', height: 'auto' }} />
        )}
        <div style={{ padding: '26px 28px 8px' }}>
          <h1 style={{ margin: '0 0 14px', fontSize: 23, lineHeight: 1.28, letterSpacing: '-0.4px', color: C.texto, fontWeight: 800 }}>
            {titulo || 'Título do e-mail'}
          </h1>
          {(paragrafos.length ? paragrafos : ['Sua mensagem aparece aqui…']).map((p, i) => (
            <p key={i} style={{ fontSize: 15, color: C.textoMedio, lineHeight: 1.65, margin: '0 0 16px' }}>
              {p}
            </p>
          ))}
        </div>
        <div style={{ padding: '0 28px 30px', textAlign: 'center' }}>
          {ctaTexto.trim() && (
            <span
              style={{
                display: 'inline-block',
                padding: '14px 32px',
                fontSize: 15,
                fontWeight: 700,
                color: C.grafite,
                background: C.oliva,
                borderRadius: 999,
              }}
            >
              {ctaTexto} →
            </span>
          )}
        </div>
        <div style={{ padding: '18px 28px 22px', background: C.grafite, borderTop: `1px solid ${C.borda}`, textAlign: 'center' }}>
          <div style={{ fontSize: 12, color: C.textoFraco }}>
            <strong style={{ color: C.textoMedio }}>Carteira CAC</strong> · seu acervo de CAC organizado e sempre à mão
          </div>
          <div style={{ fontSize: 11, color: C.textoFraco, marginTop: 8 }}>
            Você recebe por ter conta na Carteira CAC · <span style={{ color: C.textoMedio, textDecoration: 'underline' }}>Descadastrar</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Metrica({ rotulo, valor, sub }: { rotulo: string; valor: number; sub?: string }) {
  return (
    <div className="cartao" style={{ padding: '12px 14px', margin: 0 }}>
      <div style={{ fontSize: 12, color: 'var(--texto-suave)' }}>{rotulo}</div>
      <div style={{ fontSize: 22, fontWeight: 700 }}>{valor}</div>
      {sub && <div style={{ fontSize: 12, color: 'var(--texto-fraco)' }}>{sub}</div>}
    </div>
  );
}
