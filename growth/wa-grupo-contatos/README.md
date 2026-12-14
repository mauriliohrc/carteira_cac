# WA Grupo → Contatos CSV

Extensão Chrome que lê os **membros do grupo aberto** no WhatsApp Web **direto da
tela** e exporta para CSV. 100% visual, sem console.

> Uso previsto: seus próprios grupos internos. Extração automatizada contraria
> os Termos de Uso do WhatsApp e pode gerar bloqueio — use com parcimônia.

## Por que "pela tela"?

A leitura dos módulos internos do WhatsApp (abordagem anterior) quebrou porque o
WhatsApp ofusca e muda esses módulos a cada atualização. Ler o que está
renderizado na tela é **estável** e não depende disso.

**Limitação:** para contatos que você tem **salvos no celular**, o WhatsApp
mostra o **nome** (não o número) — esses saem sem número (a extensão avisa
quantos). Para quem não está salvo, o número aparece normalmente.

## Instalar / recarregar

1. `chrome://extensions` → **Modo do desenvolvedor** ligado.
2. **Carregar sem compactação** → pasta `growth/wa-grupo-contatos`
   (se já estava carregada, clique em **↻ recarregar** no card).
3. Dê **F5** em `https://web.whatsapp.com`.

## Usar

No canto inferior direito fica o painel **"Exportar contatos do grupo"**:

1. Abra o **grupo**.
2. Clique no **nome do grupo** (abre os Dados) e role até **Membros** — ou toque
   em **Ver tudo** para abrir a lista completa.
3. (Opcional) **Remover administradores** e ajustar o **formato**
   (colunas, separador `;`/`,`/tab, cabeçalho).
4. Clique em **Exportar grupo aberto**.

A extensão rola a lista sozinha até o fim, coleta todos e baixa o arquivo
`contatos_<grupo>.csv` (BOM UTF-8, abre certo no Excel). Ao final, o painel diz
quantos vieram com número e quantos só com nome.

Exemplo:
```
numero;nome;nome_do_grupo
556282500065;;Grupo Interno X
;Fulano de Tal;Grupo Interno X
```

## Se não achar a lista

O painel tenta abrir a lista de membros sozinho; se não conseguir, ele avisa —
abra manualmente (nome do grupo → Membros / Ver tudo) e clique de novo.

## Arquivos

- `manifest.json` — configuração MV3 (um único content script).
- `content.js` — painel + leitura da tela + download.
