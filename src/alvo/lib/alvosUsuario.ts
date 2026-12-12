// Preferências do usuário sobre alvos: favoritos e alvos personalizados salvos
// (modelos com nome + áreas de interesse circulares). 100% local.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';

const DIR_CAPAS = 'customs/'; // relativo ao documentDirectory

const K_FAV = 'namosca.favoritos.v1';
const K_CUSTOM = 'namosca.customs.v1';
const FAV_PADRAO = ['humanoide_pf', 'quatro_cores'];

// Área de interesse do alvo personalizado: centro + raio (frações da foto).
export interface ZonaCirculo {
  x: number;
  y: number;
  r: number;
}

export interface AlvoCustom {
  id: string; // prefixo 'c'
  nome: string;
  zonas: ZonaCirculo[];
  capa?: string; // uri da foto do alvo (capa do modelo na lista)
}

export async function getFavoritos(): Promise<string[]> {
  try {
    const v = await AsyncStorage.getItem(K_FAV);
    return v ? (JSON.parse(v) as string[]) : [...FAV_PADRAO];
  } catch {
    return [...FAV_PADRAO];
  }
}

export async function alternarFavorito(id: string): Promise<string[]> {
  const f = await getFavoritos();
  const n = f.includes(id) ? f.filter((x) => x !== id) : [...f, id];
  try {
    await AsyncStorage.setItem(K_FAV, JSON.stringify(n));
  } catch {}
  return n;
}

export async function getCustoms(): Promise<AlvoCustom[]> {
  try {
    const v = await AsyncStorage.getItem(K_CUSTOM);
    return v ? (JSON.parse(v) as AlvoCustom[]) : [];
  } catch {
    return [];
  }
}

export async function salvarCustom(a: AlvoCustom): Promise<AlvoCustom[]> {
  const list = await getCustoms();
  const i = list.findIndex((x) => x.id === a.id);
  if (i >= 0) list[i] = a;
  else list.unshift(a);
  try {
    await AsyncStorage.setItem(K_CUSTOM, JSON.stringify(list));
  } catch {}
  return list;
}

export async function removerCustom(id: string): Promise<AlvoCustom[]> {
  const list = (await getCustoms()).filter((x) => x.id !== id);
  try {
    await AsyncStorage.setItem(K_CUSTOM, JSON.stringify(list));
  } catch {}
  return list;
}

export function novoIdCustom(): string {
  return 'c' + Date.now().toString(36) + Math.floor(Math.random() * 1e5).toString(36);
}

// --- Capa do modelo (imagem persistente) -----------------------------------
// Guardamos só o caminho RELATIVO (ex.: "customs/c123.jpg"). O caminho absoluto
// do documentDirectory muda a cada instalação no iOS, então resolvemos em runtime.
export function uriCapa(rel?: string): string | undefined {
  if (!rel) return undefined;
  return (FileSystem.documentDirectory ?? '') + rel;
}

// Copia a foto p/ a pasta de documentos e devolve o caminho RELATIVO salvo.
export async function salvarCapa(id: string, fromUri: string): Promise<string | undefined> {
  try {
    const base = FileSystem.documentDirectory ?? '';
    await FileSystem.makeDirectoryAsync(base + DIR_CAPAS, { intermediates: true }).catch(() => {});
    const rel = DIR_CAPAS + id + '.jpg';
    await FileSystem.copyAsync({ from: fromUri, to: base + rel });
    return rel;
  } catch {
    return undefined;
  }
}

export async function apagarCapa(rel?: string): Promise<void> {
  if (!rel) return;
  try {
    await FileSystem.deleteAsync((FileSystem.documentDirectory ?? '') + rel, { idempotent: true });
  } catch {}
}
