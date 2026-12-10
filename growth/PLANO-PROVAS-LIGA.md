# Plano — Provas da Liga (recuperado após queda de energia 10/12)

> Estende o motor de competição que já existe (`Competicao → CategoriaCompeticao → ResultadoCompeticao` + `ranquear()` em `servidor/src/dominio/ranking.ts`), mas com modelos próprios (dono = Liga, não entidade), pois o lifecycle é diferente: inscrição, pagamento, execução, moderação.

## Regras de negócio (decididas com o dono)
- **Abrangência:** `NACIONAL` (qualquer filiado ativo da liga) ou `ESPECIFICA` (nacional, mas restrita a membros filiados vinculados a 1+ entidades selecionadas). Pode ter mais de uma entidade por prova.
- **Elegibilidade no servidor** (não só esconder na UI): não-elegível não vê a prova nem dados dela. Fonte: `FiliacaoLiga status=ativa` + `VinculoEntidade`.
- **Armamento:** cada modalidade define `categoriaArmamento` (casa com `arma.especie`) e opcionalmente `calibresPermitidos`. Auditoria via CRAF: o CRAF tem que estar presente no app na inscrição; CRAF divergente (categoria/calibre) = desqualificação na moderação.
- **Preço:** `ModalidadeProva.valorCentavos` (0 = grátis) via Asaas. `permiteMultiplasInscricoes` (bool) — se false, 1 inscrição por usuário/modalidade; se true, pode reinscrever (paga de novo = outra tentativa). **Sem passadas/valor adicional** (removido).
- **Inscrição = execução (1:1):** cada inscrição gera uma execução (vídeo + foto do alvo + Gemini + moderação).
- **Vídeo obrigatório** → YouTube playlist privada, com identificador de auditoria único, sem expor o usuário. Upload resumable: servidor (dono do OAuth) abre a sessão, app sobe os bytes direto.
- **Foto do alvo** no fim → Gemini **sugere** disparos/região/pontuação; humano decide na moderação.
- **Offline:** gravação/foto podem acontecer sem internet e sincronizam depois.
- **Moderação:** ACEITO ou REJEITADO + justificativa (nos dois casos). Aprovado → entra no ranking (`ranquear()`). Ranking = melhor execução aprovada do usuário na modalidade.
- **NÃO pode impactar versões anteriores do app** (tudo aditivo, rotas dedicadas `/api/v1/app/provas/*`, dados fora do sync genérico).

## Modelos novos (Prisma)
- **ProvaLiga** — nome, descricao, bannerUrl, regras, dataInicio, dataFim, ativo, abrangencia (NACIONAL|ESPECIFICA), valorPacoteCentavos (opcional).
- **ProvaEntidade** — join N:N provaId↔entidadeId (só quando ESPECIFICA).
- **ModalidadeProva** — provaId, nome, descricao, regras, ordenamento (MAIOR/MENOR), categoriaArmamento, calibresPermitidos (JSON, null=qualquer), valorCentavos (0=grátis), permiteMultiplasInscricoes, datas opcionais.
- **InscricaoProva** — provaId, modalidadeId, usuarioId, armaId + snapshot (armaEspecie, armaCalibre, armaNumeroSerie, crafNumero) + crafCopiaId (cópia imutável do CRAF). status (PENDENTE_PAGAMENTO|PAGA|CANCELADA), asaasPaymentId, invoiceUrl, valorCentavos. Único (modalidadeId, usuarioId) quando não permite múltiplas. Server-owned, read-only no app.
- **CrafInscricao** — cópia dos bytes do CRAF no momento da inscrição, dona=inscrição, nunca apagada quando o usuário apaga o documento dele.
- **ExecucaoProva** — inscricaoId, identificadorAuditoria (único, sem nome), youtubeVideoId/url, statusUpload, alvoUploadId, geminiContagem (JSON), geminiPontuacao, pontuacaoFinal, statusModeracao (PENDENTE|APROVADA|REJEITADA), motivoRejeicao, moderadorId, moderadoEm, realizadaEm.

## Fases
1. **Schema + migrations (servidor)** — ✅ FEITO (schema.prisma + migration 20261210120000_provas_liga). Zod em validacao.ts.
2. **Backoffice: cadastro** — ✅ FEITO (`/provas`, `/provas/nova`, `/provas/[id]`): `FormularioProva` (banner, abrangência c/ seletor de entidades, pacote), `GestaoProva` (editar/excluir + CRUD inline de modalidades + ranking por modalidade + inscritos), `FormularioModalidade` (tipo de arma, calibres, valor, múltiplas). Item "Provas" no menu top-level. Build Next limpo.
3. **Servidor: elegibilidade + inscrição + Asaas** — ✅ FEITO (`v1/appProvas.ts`, `provasComum.ts`, webhookAsaas.ts).
4. **App: listar + inscrever + pagar** — ✅ FEITO (`src/provas/{tipos,api,SecaoProvasPainel}`, `app/provas/{index,[id],inscrever,checkout}`): lista elegíveis, detalhe c/ modalidades + estado da inscrição + ranking inline, inscrição guiada (arma por espécie+calibre, CRAF obrigatório→base64), checkout Asaas em webview. tsc limpo.
5. **App: execução (câmera + alvo)** — ✅ FEITO (`app/provas/executar.tsx`, expo-camera instalado + config plugin): grava vídeo (≤3 min), envia YouTube OU servidor (plano B), fotografa alvo→Gemini+moderação. ⚠️ Exige NOVO build local (expo-camera é módulo nativo novo): `expo run:ios`/`run:android` Release.
6. **Servidor: YouTube + Gemini** — ✅ FEITO (`youtube.ts` resumable+playlist, `geminiAlvo.ts` contagem). No-op sem credenciais (GEMINI_API_KEY, YOUTUBE_*).
7. **Backoffice: moderação → ranking** — ✅ FEITO (`/provas/moderacao`): embed do vídeo, foto do alvo, sugestão Gemini, pontuação final (ao aprovar) + justificativa obrigatória; badge de pendentes na lista. Ranking por modalidade dentro de `GestaoProva`.
8. **Ranking (app + público)** — servidor pronto; ⬜ UI (reuso app competicoes/[id], público competicao/[id]). Ranking do backoffice já exibido em `GestaoProva`.
9. **Relatórios no backoffice** — ✅ FEITO (`RelatoriosProva`, dentro de `GestaoProva`): arrecadado (pagas), inscritos, pagas, realizadas, aprovadas, aguardando moderação + barras por dia e por faixa de horário (tudo calculado das inscrições).

## Estado na hora da queda
Todo o **servidor/API** pronto e com typecheck limpo (validado por tsc + prisma validate + smoke dos Zod + diff da migration — MySQL local estava fora). **Nada commitado.** Ia começar a **Fase 2b (backoffice visual)** — mapeando os padrões de competições pra fazer "bonito e intuitivo para leigos" (usar skill frontend-design).

## Diretriz de UX
UI (backoffice e app) deve ser bonita e intuitiva para leigos — usar skill frontend-design.
