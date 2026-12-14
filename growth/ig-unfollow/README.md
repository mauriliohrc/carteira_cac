# ig-unfollow — unfollow lento e supervisionado (@carteiracac)

> ⚠️ Automatizar o Instagram **viola os Termos de Uso**. Existe risco real de
> bloqueio de ação, shadowban ou suspensão da conta. Use por sua conta e risco.
> A senha **nunca** fica salva aqui — o login é manual.

## Instalação (uma vez)

```bash
cd growth/ig-unfollow
npm install
npx playwright install chromium
```

## Primeiro uso — login manual

```bash
npm run login
```

Abre o navegador. **Logue você mesmo** (inclusive 2FA). A sessão fica salva no
perfil local `.profile/` (gitignored) — você não precisa logar de novo nas
próximas vezes.

## Testar sem desfazer nada (recomendado antes de tudo)

```bash
npm run dry
```

Mostra no terminal **quem seria** desfeito, respeitando ritmo e limites, mas
sem clicar em nada de verdade.

## Rodar de verdade

1. Em `config.json`, troque `"dryRun": true` por `"dryRun": false`.
2. Rode:

```bash
npm start
```

Ele desfaz devagar até o `sessionLimit` (ou o teto diário). Rode 1–2x por dia.

## config.json

| campo | o que faz |
|---|---|
| `dailyLimit` | teto por dia (ex. 40). Conservador = mais seguro. |
| `sessionLimit` | máximo por execução (ex. 20). |
| `minDelayMs` / `maxDelayMs` | intervalo aleatório entre cada unfollow. |
| `batchSize` | a cada N unfollows, faz uma pausa longa. |
| `longPauseMinMs` / `longPauseMaxMs` | duração da pausa longa. |
| `activeHours` | só roda entre essas horas (local). Fora disso, sai. |
| `whitelist` | @ que **nunca** recebem unfollow (sem @). |
| `headless` | deixe `false` pra supervisionar na janela. |

## Recomendações de segurança

- Comece **bem conservador**: `dailyLimit` 20–30 nos primeiros dias, depois suba
  devagar se a conta não reclamar.
- Se aparecer "Ação bloqueada" / "Action blocked": **pare por 24–48h**.
- Mantenha a janela visível (`headless: false`) nos primeiros dias.
- Rode em horários de uso humano (ex. 9h–21h), não de madrugada.

## Arquivos gerados (não versionados)

- `.profile/` — sessão do navegador.
- `state.json` — contador do dia (reinicia sozinho).
- `unfollowed.log` — histórico (1 linha JSON por ação).
