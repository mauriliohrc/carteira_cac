# Máquina de SMS — validação (envio direto pelo SEU número)

App local com interface: carrega a lista (`../contatos/contatos.csv`), você define
**mensagem** e **intervalos**, clica em executar, acompanha ao vivo e baixa os
**resultados**. Teto diário, ritmo humano, link rastreável (`?ref=sms`) e
retomada (não reenvia a quem já recebeu).

## Envio direto, sem compositor

Sem root, a única forma de mandar SMS **direto (sem abrir conversa / sem tap)** é
um app com permissão `SEND_SMS`. Usamos o **Termux:API** (`termux-sms-send`), que
dispara pelo SmsManager do Android — silencioso, pelo seu chip.

> Isso contraria o ToS da operadora para volume e pode marcar seu número como
> spam. Por isso o teste é limitado (100/dia). O risco é seu — decisão sua.

## Preparar o celular (uma vez)

1. Instale **Termux** e **Termux:API** (pelo **F-Droid**, não a Play Store).
2. No Termux:
   ```bash
   pkg update && pkg install nodejs termux-api
   termux-setup-storage
   ```
3. Conceda a permissão de **SMS** ao app Termux:API (Ajustes → Apps → Termux:API).
4. Teste: `termux-sms-send -n +5562999999999 "teste"` (manda 1 SMS).

## Rodar o app (dentro do Termux)

Copie a pasta `growth/` para o celular (ou use `git`/`termux-setup-storage`) e:
```bash
cd .../growth/sms-validacao
node app.mjs
```
Abra **http://localhost:7812** no navegador do celular.

### Usar a interface do computador (opcional)
Com o celular no USB e depuração ligada, no Mac:
```bash
adb forward tcp:7812 tcp:7812
```
Agora o app abre em **http://localhost:7812** no seu computador.

## Na tela

- **Mensagem** (use `{link}`), **link rastreável**, **intervalo mín/máx (s)**,
  **limite do disparo**.
- **Simular** (marcado): roda tudo e gera resultados **sem enviar**.
- **Executar / Parar**, progresso ao vivo, tabela de resultados e
  **⬇ baixar resultados** (`resultados.csv`).

## Medir adesão

A métrica real é quantos acessaram `carteiracac.com/app?ref=sms` — veja nos logs
do site, não no "enviado".

## Modo ADB (alternativo)

Em `config.json`, `"modo": "adb"` roda do computador com o celular no USB, mas
**usa o compositor + toque** (coordenada em `adb.sendTapX/Y`, calibrada p/
1080×2340). O modo `termux` é o recomendado por ser direto.

## Arquivos
- `app.mjs` — o app (servidor + interface).
- `disparar.mjs` — versão linha de comando (mesma engine).
- `config.json` — ajustes. `estado.json`/`resultados.csv`/`enviados.log` — gerados.
