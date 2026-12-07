import { apiApp } from '@/conta/api';
import { lerToken } from '@/conta/armazenamento';
import { CHAVES, gravarConfig, lerConfig } from '@/db/config';
import {
  aplicarLote,
  coletarExclusoes,
  coletarRegistros,
  limparExclusoes,
  type RegistroSync,
} from '@/db/sync';
import { sincronizarArquivos } from './arquivos';
import { sincronizarPremiumFiliacao, sincronizarPremiumBonus } from '@/billing';
import { importarArmasAuto } from '@/parceiro/armas';
import { importarDocumentosAuto } from '@/parceiro/documentos';
import { importarShootingHouse } from '@/integracoes/habitualidades';

let rodando = false;

function emLotes<T>(itens: T[], n: number): T[][] {
  const r: T[][] = [];
  for (let i = 0; i < itens.length; i += n) r.push(itens.slice(i, i + n));
  return r;
}

export interface ResultadoSync {
  ok: boolean;
  /** Quantos registros desceram da nuvem (para decidir recarregar a UI). */
  baixados: number;
}

/**
 * Sincroniza o acervo com a nuvem (offline-first, espelho por usuário):
 * sobe o estado local (LWW) + tombstones, baixa o delta e aplica, e reconcilia
 * os arquivos. Best-effort: se faltar rede/sessão, não faz nada e não quebra.
 */
export async function sincronizar(): Promise<ResultadoSync> {
  const token = await lerToken();
  if (!token || rodando) return { ok: false, baixados: 0 };
  rodando = true;
  try {
    // PUSH — estado local + exclusões pendentes
    const registros = [...(await coletarRegistros()), ...(await coletarExclusoes())];
    for (const lote of emLotes(registros, 150)) {
      await apiApp('/sync/push', { metodo: 'POST', corpo: { registros: lote }, token });
    }
    await limparExclusoes();

    // PULL — só o que mudou desde o último cursor do servidor
    const desde = await lerConfig(CHAVES.syncCursor);
    const q = desde ? `?desde=${encodeURIComponent(desde)}` : '';
    const resp = await apiApp<{ registros: RegistroSync[]; servidorAgora: string }>(
      `/sync/pull${q}`,
      { token }
    );
    // Aplica resiliente (ordena pai→filho, isola falhas). O cursor avança SEMPRE
    // que o pull chegou: antes, uma falha de FK no meio do lote abortava tudo e
    // o cursor nunca era salvo — o acervo não descia nunca.
    await aplicarLote(resp.registros);
    await gravarConfig(CHAVES.syncCursor, resp.servidorAgora);

    // Reconcilia o Premium por filiação à liga (a filiação chega como registro
    // 'filiacoes'): filiado vigente → concede Premium; vencido → limpa a origem.
    await sincronizarPremiumFiliacao();
    // Idem para o BÔNUS de Premium (registro 'bonus_premium'): vigente → concede;
    // vencido → limpa a origem (o app oferece a renovação).
    await sincronizarPremiumBonus();

    // Arquivos (PDFs/fotos): sobe os que faltam, baixa os ausentes.
    await sincronizarArquivos(token);

    // Importa automaticamente o acervo, os documentos e as habitualidades da
    // Shooting House (sem duplicar). Uma falha num parceiro não derruba o sync.
    const armasImportadas = await importarArmasAuto();
    const docsImportados = await importarDocumentosAuto();
    const habitsImportadas = await importarShootingHouse()
      .then((r) => r.importadas)
      .catch(() => 0);

    return {
      ok: true,
      baixados: resp.registros.length + armasImportadas + docsImportados + habitsImportadas,
    };
  } catch {
    return { ok: false, baixados: 0 };
  } finally {
    rodando = false;
  }
}
