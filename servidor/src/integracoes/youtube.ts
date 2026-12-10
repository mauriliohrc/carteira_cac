/**
 * Upload do vídeo da prova para o YouTube, para AUDITORIA. O servidor é o dono
 * das credenciais (OAuth do canal) — o app nunca as vê. Para não subir o vídeo
 * duas vezes (app→servidor→YouTube), o servidor INICIA uma sessão de upload
 * "resumable" e entrega ao app só a URL da sessão (uma credencial descartável e
 * escopada); o app envia os bytes direto ao YouTube e depois informa o videoId.
 *
 * O vídeo entra numa playlist PRIVADA e o título é o identificador de auditoria
 * (NÃO expõe o usuário). Config por env; sem ela, as funções são no-op.
 *
 *   YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, YOUTUBE_REFRESH_TOKEN
 *   YOUTUBE_PLAYLIST_ID            playlist (privada) de destino
 *   YOUTUBE_PRIVACY               'unlisted' (padrão) | 'private' | 'public'
 */
const CLIENT_ID = process.env.YOUTUBE_CLIENT_ID ?? '';
const CLIENT_SECRET = process.env.YOUTUBE_CLIENT_SECRET ?? '';
const REFRESH_TOKEN = process.env.YOUTUBE_REFRESH_TOKEN ?? '';
const PLAYLIST_ID = process.env.YOUTUBE_PLAYLIST_ID ?? '';
const PRIVACY = process.env.YOUTUBE_PRIVACY ?? 'unlisted';

export function youtubeDisponivel(): boolean {
  return Boolean(CLIENT_ID && CLIENT_SECRET && REFRESH_TOKEN);
}

/** Link público do vídeo a partir do id (watch URL). */
export function urlDoVideo(videoId: string): string {
  return `https://www.youtube.com/watch?v=${videoId}`;
}

/** Troca o refresh token por um access token de curta duração. */
async function obterAccessToken(): Promise<string> {
  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: CLIENT_ID,
      client_secret: CLIENT_SECRET,
      refresh_token: REFRESH_TOKEN,
      grant_type: 'refresh_token',
    }).toString(),
  });
  if (!resp.ok) throw new Error(`YouTube OAuth ${resp.status}: ${await resp.text().catch(() => '')}`);
  const dados = (await resp.json()) as { access_token?: string };
  if (!dados.access_token) throw new Error('YouTube OAuth: sem access_token');
  return dados.access_token;
}

export interface SessaoUpload {
  /** URL da sessão resumable: o app faz PUT dos bytes do vídeo aqui. */
  uploadUrl: string;
}

/**
 * Inicia uma sessão de upload resumable e devolve a URL da sessão. O app envia
 * os bytes direto para essa URL (PUT com o vídeo). Devolve null se o YouTube não
 * estiver configurado (nesse caso o vídeo fica pendente de envio).
 *
 * @param contentLength tamanho do vídeo em bytes (o YouTube exige no início).
 */
export async function criarSessaoUpload(opts: {
  titulo: string;
  descricao?: string;
  contentLength: number;
  mime?: string;
}): Promise<SessaoUpload | null> {
  if (!youtubeDisponivel()) return null;
  const token = await obterAccessToken();

  const metadata = {
    snippet: {
      title: opts.titulo,
      description: opts.descricao ?? '',
    },
    status: { privacyStatus: PRIVACY, selfDeclaredMadeForKids: false },
  };

  const resp = await fetch(
    'https://www.googleapis.com/upload/youtube/v3/videos?uploadType=resumable&part=snippet,status',
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Length': String(opts.contentLength),
        'X-Upload-Content-Type': opts.mime ?? 'video/*',
      },
      body: JSON.stringify(metadata),
    }
  );
  if (!resp.ok) {
    throw new Error(`YouTube iniciar upload ${resp.status}: ${await resp.text().catch(() => '')}`);
  }
  const uploadUrl = resp.headers.get('location');
  if (!uploadUrl) throw new Error('YouTube: sessão de upload sem Location');
  return { uploadUrl };
}

/**
 * Adiciona um vídeo (já enviado pelo app) à playlist privada de auditoria.
 * No-op silencioso se o YouTube/playlist não estiverem configurados.
 */
export async function adicionarNaPlaylist(videoId: string): Promise<void> {
  if (!youtubeDisponivel() || !PLAYLIST_ID) return;
  const token = await obterAccessToken();
  const resp = await fetch(
    'https://www.googleapis.com/youtube/v3/playlistItems?part=snippet',
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        snippet: { playlistId: PLAYLIST_ID, resourceId: { kind: 'youtube#video', videoId } },
      }),
    }
  );
  if (!resp.ok) {
    throw new Error(`YouTube playlist ${resp.status}: ${await resp.text().catch(() => '')}`);
  }
}
