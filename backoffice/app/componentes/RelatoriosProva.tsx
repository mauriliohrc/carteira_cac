'use client';

import { useMemo } from 'react';
import { reais } from '@/lib/formato';
import type { InscricaoProva } from '@/lib/tipos';

/** Um número grande com rótulo — bloco de destaque do painel. */
function Tile({ rotulo, valor, cor }: { rotulo: string; valor: string; cor?: string }) {
  return (
    <div
      className="cartao"
      style={{ padding: '14px 16px', display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}
    >
      <span style={{ fontSize: 22, fontWeight: 700, color: cor ?? 'var(--texto)' }}>{valor}</span>
      <span className="subtitulo" style={{ margin: 0, fontSize: 12 }}>
        {rotulo}
      </span>
    </div>
  );
}

/** Mini gráfico de barras horizontais (rótulo + barra proporcional). */
function Barras({ titulo, dados }: { titulo: string; dados: { rotulo: string; valor: number }[] }) {
  const max = Math.max(1, ...dados.map((d) => d.valor));
  return (
    <div className="cartao" style={{ flex: 1, minWidth: 260 }}>
      <h3 style={{ margin: '0 0 10px', fontSize: 14 }}>{titulo}</h3>
      {dados.length === 0 ? (
        <p className="subtitulo" style={{ margin: 0 }}>
          Sem dados ainda.
        </p>
      ) : (
        <div style={{ display: 'grid', gap: 6 }}>
          {dados.map((d) => (
            <div key={d.rotulo} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: 12, width: 64, color: 'var(--texto-suave)', textAlign: 'right' }}>
                {d.rotulo}
              </span>
              <div style={{ flex: 1, background: 'var(--superficie-2)', borderRadius: 6, height: 18 }}>
                <div
                  style={{
                    width: `${(d.valor / max) * 100}%`,
                    minWidth: d.valor > 0 ? 3 : 0,
                    height: '100%',
                    background: 'var(--acento)',
                    borderRadius: 6,
                  }}
                />
              </div>
              <span style={{ fontSize: 12, width: 28, fontWeight: 600 }}>{d.valor}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function RelatoriosProva({ inscricoes }: { inscricoes: InscricaoProva[] }) {
  const r = useMemo(() => {
    // "Paga" para fins financeiros = confirmada E com valor > 0 (grátis entra
    // como PAGA no sistema, mas não representa arrecadação nem pagamento real).
    const pagas = inscricoes.filter((i) => i.status === 'PAGA' && i.valorCentavos > 0);
    const gratuitas = inscricoes.filter((i) => i.status === 'PAGA' && i.valorCentavos === 0).length;
    const arrecadado = pagas.reduce((s, i) => s + i.valorCentavos, 0);
    const realizadas = inscricoes.filter((i) => i.execucao?.realizadaEm).length;
    const aprovadas = inscricoes.filter((i) => i.execucao?.statusModeracao === 'ACEITO').length;
    const pendentesModeracao = inscricoes.filter(
      (i) => i.execucao && i.execucao.statusModeracao === 'PENDENTE' && i.execucao.alvoUploadId
    ).length;

    // Inscrições por dia (data da inscrição).
    const porDiaMapa = new Map<string, number>();
    for (const i of inscricoes) {
      const d = new Date(i.criadoEm);
      const chave = d.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' });
      porDiaMapa.set(chave, (porDiaMapa.get(chave) ?? 0) + 1);
    }
    const porDia = [...porDiaMapa.entries()]
      .map(([rotulo, valor]) => ({ rotulo, valor }))
      .slice(-10);

    // Execuções por faixa de horário (quando foram realizadas).
    const faixas = [
      { rotulo: '00–06h', de: 0, ate: 6 },
      { rotulo: '06–12h', de: 6, ate: 12 },
      { rotulo: '12–18h', de: 12, ate: 18 },
      { rotulo: '18–24h', de: 18, ate: 24 },
    ];
    const porHorario = faixas.map((f) => ({
      rotulo: f.rotulo,
      valor: inscricoes.filter((i) => {
        if (!i.execucao?.realizadaEm) return false;
        const h = new Date(i.execucao.realizadaEm).getHours();
        return h >= f.de && h < f.ate;
      }).length,
    }));

    return {
      total: inscricoes.length,
      pagas: pagas.length,
      gratuitas,
      arrecadado,
      realizadas,
      aprovadas,
      pendentesModeracao,
      porDia,
      porHorario,
    };
  }, [inscricoes]);

  if (inscricoes.length === 0) return null;

  return (
    <>
      <h2 style={{ marginTop: 28 }}>Relatórios</h2>
      <div
        className="grade"
        style={{ gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: 12 }}
      >
        <Tile rotulo="Arrecadado" valor={reais(r.arrecadado)} cor="var(--latao)" />
        <Tile rotulo="Inscritos" valor={String(r.total)} />
        <Tile rotulo="Pagamentos confirmados" valor={String(r.pagas)} cor="var(--ok)" />
        <Tile rotulo="Inscrições gratuitas" valor={String(r.gratuitas)} />
        <Tile rotulo="Provas realizadas" valor={String(r.realizadas)} />
        <Tile rotulo="Aprovadas" valor={String(r.aprovadas)} cor="var(--ok)" />
        <Tile rotulo="Aguardando moderação" valor={String(r.pendentesModeracao)} cor="var(--latao)" />
      </div>

      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 12 }}>
        <Barras titulo="Inscrições por dia" dados={r.porDia} />
        <Barras titulo="Execuções por horário" dados={r.porHorario} />
      </div>
    </>
  );
}
