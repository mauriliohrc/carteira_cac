/**
 * Análise do ALVO por VISÃO (Google Gemini) — conta os disparos na foto do alvo
 * da prova, em qual região caíram e a pontuação de cada um. É uma SUGESTÃO: o
 * resultado fica pendente de moderação humana no backoffice (o moderador
 * confirma/corrige antes de entrar no ranking).
 *
 * Reaproveita a mesma chave/modelo de {@link geminiExtracao}. Sem a chave
 * (GEMINI_API_KEY) a função é no-op (devolve null) — nada quebra.
 */
const API_KEY = process.env.GEMINI_API_KEY ?? '';
const MODELO = process.env.GEMINI_MODEL ?? 'gemini-flash-latest';

export function geminiAlvoDisponivel(): boolean {
  return API_KEY.length > 0;
}

/** Um disparo identificado no alvo. */
export interface DisparoAlvo {
  /** Região/anel atingido (ex.: "10", "9", "centro", "fora"). */
  regiao: string;
  /** Pontuação atribuída ao disparo. */
  pontos: number;
  /** Posição do furo na imagem, normalizada 0..1 (x=esq→dir, y=topo→baixo). */
  x: number;
  y: number;
}

/** Resultado da análise do alvo (sugestão da IA). */
export interface AnaliseAlvo {
  disparos: DisparoAlvo[];
  /** Total de disparos contados. */
  quantidade: number;
  /** Soma das pontuações. */
  pontuacaoTotal: number;
  /** Observação livre da IA (ex.: foto borrada, alvo parcialmente visível). */
  observacao?: string;
}

interface RespostaGemini {
  candidates?: { content?: { parts?: { text?: string }[] } }[];
}

/**
 * Analisa a foto do alvo. Devolve `null` se o Gemini estiver indisponível ou a
 * resposta não puder ser interpretada (nesses casos o moderador conta na mão).
 */
export async function analisarAlvo(base64: string, mime: string): Promise<AnaliseAlvo | null> {
  if (!geminiAlvoDisponivel()) return null;

  const prompt =
    `Você é um juiz de tiro esportivo. A imagem é a foto de um ALVO de papel após uma série de disparos. ` +
    `Identifique cada furo de projétil, em qual anel/região do alvo ele caiu e a pontuação correspondente ` +
    `(convenção usual: anel central vale mais; fora do alvo vale 0). ` +
    `Para CADA furo, informe a posição na imagem normalizada de 0 a 1: "x" (0=esquerda, 1=direita) ` +
    `e "y" (0=topo, 1=base), apontando o centro do furo. ` +
    `Responda APENAS um JSON (sem markdown) no formato: ` +
    `{"disparos":[{"x":0.5,"y":0.5,"regiao":"10","pontos":10}], "quantidade":N, "pontuacaoTotal":S, "observacao":"..."}. ` +
    `"quantidade" = número de furos; "pontuacaoTotal" = soma dos pontos. ` +
    `Se a foto estiver ruim (borrada, mal iluminada, alvo cortado), diga isso em "observacao" e conte o que der.`;

  const url = `https://generativelanguage.googleapis.com/v1beta/models/${MODELO}:generateContent?key=${API_KEY}`;
  const corpo = {
    contents: [{ parts: [{ text: prompt }, { inline_data: { mime_type: mime, data: base64 } }] }],
    generationConfig: { temperature: 0, responseMimeType: 'application/json' },
  };

  let obj: Record<string, unknown>;
  try {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
    if (!resp.ok) return null;
    const dados = (await resp.json()) as RespostaGemini;
    const texto = dados.candidates?.[0]?.content?.parts?.[0]?.text ?? '{}';
    obj = JSON.parse(texto);
  } catch {
    return null;
  }

  const disparosRaw = Array.isArray(obj.disparos) ? obj.disparos : [];
  const clamp01 = (v: unknown) => {
    const n = Number(v);
    if (Number.isNaN(n)) return 0;
    return Math.min(1, Math.max(0, n));
  };
  const disparos: DisparoAlvo[] = disparosRaw
    .map((d) => d as Record<string, unknown>)
    .map((d) => ({
      regiao: typeof d.regiao === 'string' ? d.regiao : String(d.regiao ?? ''),
      pontos: Number(d.pontos) || 0,
      x: clamp01(d.x),
      y: clamp01(d.y),
    }));

  const quantidade =
    typeof obj.quantidade === 'number' ? obj.quantidade : disparos.length;
  const pontuacaoTotal =
    typeof obj.pontuacaoTotal === 'number'
      ? obj.pontuacaoTotal
      : disparos.reduce((s, d) => s + d.pontos, 0);

  return {
    disparos,
    quantidade,
    pontuacaoTotal,
    observacao: typeof obj.observacao === 'string' ? obj.observacao : undefined,
  };
}
