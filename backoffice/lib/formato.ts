export function dataHora(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

/** Centavos -> "R$ 1.234,56". Zero vira "Grátis" quando `gratisSeZero`. */
export function reais(centavos: number | null | undefined, gratisSeZero = false): string {
  const v = centavos ?? 0;
  if (gratisSeZero && v === 0) return 'Grátis';
  return (v / 100).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  });
}

/** "agora há pouco", "há 3 min", "há 2 h", "há 5 d". */
export function tempoRelativo(iso: string | null): string {
  if (!iso) return 'nunca';
  const ms = Date.now() - new Date(iso).getTime();
  const min = Math.floor(ms / 60000);
  if (min < 1) return 'agora há pouco';
  if (min < 60) return `há ${min} min`;
  const h = Math.floor(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.floor(h / 24);
  return `há ${d} d`;
}
