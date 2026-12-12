// Persistência 100% local (sem conta, sem servidor) das análises de alvo.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import type { Mao, Ponto, Resultado, ResultadoZona } from './diagnostico';
import type { MoldeId } from './moldes';

const CHAVE = 'namosca.sessoes.v1';
const DIR_FOTOS = 'historico/'; // cópia própria da foto (relativo ao documentDirectory)

// A foto do histórico é SEMPRE uma cópia própria (independente do template/modelo
// e do cache temporário do ImagePicker). Guardamos o caminho RELATIVO e resolvemos
// em runtime. Sessões antigas têm URI absoluta (file://...) — devolvida como está.
export function uriFoto(rel: string): string {
  if (!rel || rel.includes('://')) return rel;
  return (FileSystem.documentDirectory ?? '') + rel;
}

export interface Sessao {
  id: string;
  criadoEm: number; // epoch ms
  mao: Mao;
  fotoUri: string;
  objetivo: Ponto;
  disparos: Ponto[];
  resultado: Resultado; // primário (= resultados[0]); mantido p/ retrocompat
  resultados?: ResultadoZona[]; // diagnóstico por área de objetivo
  // Opcionais (sessões antigas não têm): molde escolhido e o quadrilátero de
  // encaixe em perspectiva (4 cantos normalizados TL,TR,BR,BL).
  molde?: MoldeId;
  raioRef?: number; // legado (versões antigas)
  cantos?: Ponto[];
}

export async function listarSessoes(): Promise<Sessao[]> {
  try {
    const bruto = await AsyncStorage.getItem(CHAVE);
    const lista: Sessao[] = bruto ? JSON.parse(bruto) : [];
    return lista.sort((a, b) => b.criadoEm - a.criadoEm);
  } catch {
    return [];
  }
}

export async function salvarSessao(s: Omit<Sessao, 'id' | 'criadoEm'>): Promise<Sessao> {
  const lista = await listarSessoes();
  const id = `${Date.now()}_${Math.round(Math.random() * 1e6)}`;
  // Copia a foto p/ armazenamento próprio do histórico (não depende do template).
  let fotoRel = s.fotoUri;
  try {
    const base = FileSystem.documentDirectory ?? '';
    await FileSystem.makeDirectoryAsync(base + DIR_FOTOS, { intermediates: true }).catch(() => {});
    const rel = DIR_FOTOS + id + '.jpg';
    await FileSystem.copyAsync({ from: s.fotoUri, to: base + rel });
    fotoRel = rel;
  } catch {
    /* mantém a uri original se a cópia falhar */
  }
  const nova: Sessao = { ...s, fotoUri: fotoRel, id, criadoEm: Date.now() };
  await AsyncStorage.setItem(CHAVE, JSON.stringify([nova, ...lista]));
  return nova;
}

export async function removerSessao(id: string): Promise<void> {
  const lista = await listarSessoes();
  const alvo = lista.find((s) => s.id === id);
  if (alvo && alvo.fotoUri && !alvo.fotoUri.includes('://')) {
    try {
      await FileSystem.deleteAsync((FileSystem.documentDirectory ?? '') + alvo.fotoUri, { idempotent: true });
    } catch {}
  }
  await AsyncStorage.setItem(CHAVE, JSON.stringify(lista.filter((s) => s.id !== id)));
}

export async function limparSessoes(): Promise<void> {
  await AsyncStorage.removeItem(CHAVE);
}
