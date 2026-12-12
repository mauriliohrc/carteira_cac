'use client';

import { useEffect, useState } from 'react';

/** Itens por página — padrão compartilhado por todas as tabelas do backoffice. */
export const TAMANHO_PAGINA = 20;

/**
 * Pagina um array no cliente (para listas já carregadas por inteiro). Mantém a
 * página corrente dentro do intervalo quando a lista encolhe — ex.: ao excluir
 * um item ou aplicar um filtro que reduz o total, volta para a página 1.
 */
export function usePaginacaoLocal<T>(itens: T[], tamanho = TAMANHO_PAGINA) {
  const [pagina, setPagina] = useState(1);
  const total = itens.length;
  const totalPaginas = Math.max(1, Math.ceil(total / tamanho));

  useEffect(() => {
    if (pagina > totalPaginas) setPagina(1);
  }, [pagina, totalPaginas]);

  const inicio = (pagina - 1) * tamanho;
  const visiveis = itens.slice(inicio, inicio + tamanho);
  return { pagina, setPagina, total, totalPaginas, visiveis };
}

/**
 * Rodapé de paginação — mesmo visual do rodapé da lista de usuários
 * (classe `.paginacao`). Some sozinho quando há uma página só.
 */
export function Paginacao({
  pagina,
  totalPaginas,
  total,
  rotulo = 'itens',
  onMudar,
}: {
  pagina: number;
  totalPaginas: number;
  total: number;
  rotulo?: string;
  onMudar: (pagina: number) => void;
}) {
  if (totalPaginas <= 1) return null;
  return (
    <div className="paginacao">
      <span className="info">
        Página {pagina} de {totalPaginas} · {total} {rotulo}
      </span>
      <div className="controles">
        <button className="secundario pequeno" disabled={pagina <= 1} onClick={() => onMudar(pagina - 1)}>
          Anterior
        </button>
        <button className="secundario pequeno" disabled={pagina >= totalPaginas} onClick={() => onMudar(pagina + 1)}>
          Próxima
        </button>
      </div>
    </div>
  );
}
