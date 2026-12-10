import * as FS from 'expo-file-system/legacy';

import { apiApp } from '@/conta/api';
import { lerToken } from '@/conta/armazenamento';
import { API_APP } from '@/conta/config';
import type {
  CategoriaArmamento,
  InicioExecucao,
  Inscricao,
  Prova,
  RankingModalidade,
} from './tipos';

/** Lista as provas da liga elegíveis para o usuário. Sem token → lista vazia. */
export async function listarProvas(): Promise<Prova[]> {
  const token = await lerToken();
  if (!token) return [];
  const r = await apiApp<{ provas: Prova[] }>('/provas', { token });
  return r.provas;
}

export async function obterProva(id: string): Promise<Prova> {
  const token = await lerToken();
  const r = await apiApp<{ prova: Prova }>(`/provas/${id}`, { token });
  return r.prova;
}

export interface DadosInscricao {
  modalidadeId: string;
  armaId: string;
  armaEspecie?: string | null;
  armaCalibre?: string | null;
  armaNumeroSerie?: string | null;
  crafNumero?: string | null;
  /** CRAF em base64 (sem o prefixo data:) — obrigatório. */
  crafBase64: string;
  crafMime: string;
}

export async function inscrever(
  dados: DadosInscricao
): Promise<{ inscricao: Inscricao; invoiceUrl: string | null }> {
  const token = await lerToken();
  return apiApp<{ inscricao: Inscricao; invoiceUrl: string | null }>('/provas/inscricoes', {
    metodo: 'POST',
    corpo: dados,
    token,
  });
}

export async function cancelarInscricao(id: string): Promise<void> {
  const token = await lerToken();
  await apiApp(`/provas/inscricoes/${id}`, { metodo: 'DELETE', token });
}

export async function iniciarExecucao(
  inscricaoId: string,
  dados: { contentLength: number; mime?: string; realizadaEm?: string }
): Promise<InicioExecucao> {
  const token = await lerToken();
  return apiApp<InicioExecucao>(`/provas/inscricoes/${inscricaoId}/execucao`, {
    metodo: 'POST',
    corpo: dados,
    token,
  });
}

export async function confirmarVideo(execucaoId: string, youtubeVideoId: string): Promise<void> {
  const token = await lerToken();
  await apiApp(`/provas/execucoes/${execucaoId}/video`, {
    metodo: 'POST',
    corpo: { youtubeVideoId },
    token,
  });
}

/** Progresso de upload: fração 0..1. */
export type AoProgredir = (fracao: number) => void;

/** Sobe um arquivo (bytes crus) com acompanhamento de progresso. */
async function uploadComProgresso(
  url: string,
  fileUri: string,
  mime: string,
  aoProgredir?: AoProgredir
): Promise<void> {
  const token = await lerToken();
  const task = FS.createUploadTask(
    url,
    fileUri,
    {
      httpMethod: 'POST',
      uploadType: FS.FileSystemUploadType.BINARY_CONTENT,
      headers: {
        'Content-Type': mime,
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    },
    (d) => {
      if (aoProgredir && d.totalBytesExpectedToSend > 0) {
        aoProgredir(Math.min(1, d.totalBytesSent / d.totalBytesExpectedToSend));
      }
    }
  );
  const resp = await task.uploadAsync();
  if (!resp || resp.status < 200 || resp.status >= 300) {
    throw new Error(`Falha no envio (${resp?.status ?? 0})`);
  }
}

/** Plano B: sobe o vídeo direto para o servidor (streaming + progresso). */
export async function enviarVideoServidor(
  execucaoId: string,
  fileUri: string,
  mime = 'video/mp4',
  aoProgredir?: AoProgredir
): Promise<void> {
  await uploadComProgresso(
    `${API_APP}/provas/execucoes/${execucaoId}/video-arquivo`,
    fileUri,
    mime,
    aoProgredir
  );
}

/** Sobe a foto do alvo (binário, com progresso) — roda o Gemini no servidor. */
export async function enviarAlvoServidor(
  execucaoId: string,
  fileUri: string,
  mime = 'image/jpeg',
  aoProgredir?: AoProgredir
): Promise<void> {
  await uploadComProgresso(
    `${API_APP}/provas/execucoes/${execucaoId}/alvo-arquivo`,
    fileUri,
    mime,
    aoProgredir
  );
}

export async function enviarAlvo(
  execucaoId: string,
  dados: { base64: string; mime: string }
): Promise<{ execucao: unknown }> {
  const token = await lerToken();
  return apiApp<{ execucao: unknown }>(`/provas/execucoes/${execucaoId}/alvo`, {
    metodo: 'POST',
    corpo: dados,
    token,
  });
}

export async function rankingModalidade(modalidadeId: string): Promise<RankingModalidade> {
  const token = await lerToken();
  return apiApp<RankingModalidade>(`/provas/modalidades/${modalidadeId}/ranking`, { token });
}

// -------------------------------------------------------------- utilidades

/** 'AAAA-MM-DD…' -> '31/12/2026'. */
export function formatarData(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}/${d.getFullYear()}`;
}

/** Centavos -> "R$ 1.234,56"; 0 -> "Grátis" (quando pedido). */
export function reais(centavos: number | null | undefined, gratisSeZero = false): string {
  const v = centavos ?? 0;
  if (gratisSeZero && v === 0) return 'Grátis';
  return `R$ ${(v / 100).toFixed(2).replace('.', ',')}`;
}

/** Normaliza texto para comparação (minúsculo, sem acento). */
function normalizar(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

const ESPECIE_POR_CATEGORIA: Record<CategoriaArmamento, string> = {
  PISTOLA: 'pistola',
  REVOLVER: 'revolver',
  CARABINA: 'carabina',
  FUZIL: 'fuzil',
  ESPINGARDA: 'espingarda',
};

/** A arma (pela espécie) serve para a categoria de armamento da modalidade? */
export function armaServeCategoria(
  especie: string | null,
  categoria: CategoriaArmamento
): boolean {
  if (!especie) return false;
  return normalizar(especie) === ESPECIE_POR_CATEGORIA[categoria];
}

/** O calibre da arma é aceito pela modalidade (vazio = qualquer)? */
export function calibreAceito(calibre: string | null, permitidos: string[]): boolean {
  if (permitidos.length === 0) return true;
  if (!calibre) return false;
  const c = normalizar(calibre);
  return permitidos.some((p) => normalizar(p) === c);
}
