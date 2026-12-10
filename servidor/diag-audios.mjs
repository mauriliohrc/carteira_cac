import { prisma } from './dist/src/db/cliente.js';
import { spawnSync } from 'node:child_process';
import ffmpegStaticImport from 'ffmpeg-static';
const ffmpeg = ffmpegStaticImport;

// Últimas mensagens de áudio de SAÍDA (enviadas pelo atendimento).
const msgs = await prisma.mensagemWhats.findMany({
  where: { tipo: 'AUDIO', direcao: 'SAIDA' },
  orderBy: { timestamp: 'desc' },
  take: 8,
  select: { id: true, timestamp: true, waId: true, midiaMime: true, midiaNome: true, midiaDados: true },
});

console.log(`Áudios de SAÍDA recentes: ${msgs.length}\n`);
function ffprobe(buf) {
  if (!buf) return 'sem bytes';
  const r = spawnSync(ffmpeg, ['-v', 'error', '-i', 'pipe:0', '-f', 'null', '-'], { input: buf });
  // usa ffmpeg -i p/ ler o cabeçalho; o stderr traz o formato detectado
  const r2 = spawnSync(ffmpeg, ['-hide_banner', '-i', 'pipe:0'], { input: buf });
  const info = (r2.stderr?.toString() || '').match(/Input #0.*|Audio:.*|Duration:.*/g);
  return info ? info.join(' | ') : 'formato não detectado';
}
for (const m of msgs) {
  const buf = m.midiaDados ? Buffer.from(m.midiaDados) : null;
  const magic = buf ? buf.subarray(0, 4).toString('latin1') : '----';
  const hexMagic = buf ? buf.subarray(0, 4).toString('hex') : '';
  console.log(`• ${m.timestamp.toISOString()} | waId=${m.waId ? 'sim' : 'NÃO'} | mime="${m.midiaMime}" | ${buf?.length || 0} bytes | magic="${magic}" (${hexMagic})`);
  console.log(`    ffprobe: ${ffprobe(buf)}`);
}
await prisma.$disconnect();
