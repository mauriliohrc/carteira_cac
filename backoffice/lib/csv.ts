/** Escapa um campo para CSV (aspas quando necessário). */
function campo(v: string | number | null | undefined): string {
  const s = v == null ? '' : String(v);
  return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * Gera um CSV (delimitado por ";", compatível com Excel pt-BR) e dispara o
 * download no navegador. `linhas[0]` normalmente é o cabeçalho.
 */
export function baixarCsv(nomeArquivo: string, linhas: (string | number | null | undefined)[][]): void {
  const conteudo = '﻿' + linhas.map((l) => l.map(campo).join(';')).join('\r\n');
  const blob = new Blob([conteudo], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nomeArquivo.endsWith('.csv') ? nomeArquivo : `${nomeArquivo}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
