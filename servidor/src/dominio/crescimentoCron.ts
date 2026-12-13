// ============================================================================
// Cron de rede de segurança do CRESCIMENTO: varre periodicamente os premiums de
// BÔNUS/INDICAÇÃO já vencidos e rebaixa a flag `premium` no servidor (o app já
// derruba sozinho pela data no sync; isto mantém o backoffice/segmentação em dia).
// ============================================================================
import { revogarBonusVencidos } from './crescimento.js';

const INTERVALO_MS = 6 * 60 * 60 * 1000; // varre a cada 6h

interface Logger {
  info: (obj: unknown, msg?: string) => void;
  error: (obj: unknown, msg?: string) => void;
}

export function iniciarCronBonus(log?: Logger): void {
  const rodar = async () => {
    try {
      const n = await revogarBonusVencidos();
      if (n) log?.info({ n }, '[cron bonus] premium de bônus/indicação vencido rebaixado');
    } catch (e) {
      log?.error({ e }, '[cron bonus] falha na varredura');
    }
  };

  // Primeira varredura pouco depois do boot; depois, periódica. `unref` evita
  // segurar o processo vivo só por causa do timer.
  setTimeout(rodar, 90_000).unref();
  setInterval(rodar, INTERVALO_MS).unref();
}
