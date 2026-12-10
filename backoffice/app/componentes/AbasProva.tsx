'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

export type AbaProva = 'visao' | 'financeiro' | 'ranking' | 'moderacao' | 'editar';

const ABAS: { chave: AbaProva; rotulo: string; sufixo: string }[] = [
  { chave: 'visao', rotulo: 'Visão geral', sufixo: '' },
  { chave: 'financeiro', rotulo: 'Financeiro', sufixo: '/financeiro' },
  { chave: 'ranking', rotulo: 'Ranking', sufixo: '/ranking' },
  { chave: 'moderacao', rotulo: 'Moderação', sufixo: '/moderacao' },
  { chave: 'editar', rotulo: 'Editar', sufixo: '/editar' },
];

/**
 * Cabeçalho + navegação por abas das telas de uma prova. Cada tela da prova
 * (visão geral, financeiro, ranking, moderação, edição) renderiza isto no topo.
 */
export function AbasProva({
  provaId,
  nome,
  ativa,
  pendentes,
}: {
  provaId: string;
  nome?: string;
  ativa: AbaProva;
  /** Qtd. de execuções aguardando moderação (badge na aba). */
  pendentes?: number;
}) {
  const pathname = usePathname();
  return (
    <div style={{ marginBottom: 20 }}>
      <p style={{ marginTop: 0 }}>
        <Link href="/provas">← Provas da Liga</Link>
      </p>
      <h1 style={{ marginBottom: 12 }}>{nome ?? 'Prova'}</h1>
      <nav
        style={{
          display: 'flex',
          gap: 4,
          flexWrap: 'wrap',
          borderBottom: '1px solid var(--borda)',
          paddingBottom: 0,
        }}
      >
        {ABAS.map((a) => {
          const href = `/provas/${provaId}${a.sufixo}`;
          const atv = a.chave === ativa || pathname === href;
          return (
            <Link
              key={a.chave}
              href={href}
              style={{
                padding: '9px 14px',
                borderBottom: atv ? '2px solid var(--acento)' : '2px solid transparent',
                color: atv ? 'var(--texto)' : 'var(--texto-suave)',
                fontWeight: atv ? 700 : 500,
                fontSize: 14,
                textDecoration: 'none',
                marginBottom: -1,
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
              }}
            >
              {a.rotulo}
              {a.chave === 'moderacao' && pendentes ? (
                <span
                  style={{
                    background: 'var(--perigo)',
                    color: '#fff',
                    borderRadius: 999,
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '0 6px',
                    lineHeight: '17px',
                  }}
                >
                  {pendentes}
                </span>
              ) : null}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
