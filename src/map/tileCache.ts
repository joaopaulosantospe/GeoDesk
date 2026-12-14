/**
 * Cache persistente de tiles em disco para funcionamento offline de todos os mapas base.
 *
 * Quando o usuário navega com internet, cada tile carregado é salvo no disco
 * (`userData/tile-cache/<basemapId>/<z>/<x>/<y>.tile`). Quando ficar sem internet,
 * o GeoDesk lê esses tiles diretamente do disco sem precisar de rede.
 */

const MEMORY_BLOB_LIMIT = 500;
const blobCache = new Map<string, string>();
let transparentUrl: string | null = null;

function rememberBlob(key: string, url: string): void {
  if (blobCache.has(key)) {
    const old = blobCache.get(key)!;
    blobCache.delete(key);
    blobCache.set(key, old);
    return;
  }
  if (blobCache.size >= MEMORY_BLOB_LIMIT) {
    const oldest = blobCache.keys().next().value;
    if (oldest !== undefined) {
      const oldUrl = blobCache.get(oldest);
      if (oldUrl) URL.revokeObjectURL(oldUrl);
      blobCache.delete(oldest);
    }
  }
  blobCache.set(key, url);
}

/** Retorna PNG 256×256 transparente para tiles ausentes no modo offline. */
export function transparentTileUrl(): string {
  if (transparentUrl) return transparentUrl;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    transparentUrl = canvas.toDataURL('image/png');
  } catch {
    transparentUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  }
  return transparentUrl;
}

/** Lê um tile do cache em disco e retorna uma `blob:` URL (ou `null` se não existir). */
export async function getCachedTileBlobUrl(
  cacheId: string,
  z: number,
  x: number,
  y: number,
): Promise<string | null> {
  const key = `${cacheId}:${z}/${x}/${y}`;
  const mem = blobCache.get(key);
  if (mem) {
    rememberBlob(key, mem);
    return mem;
  }

  const api = window.geodeskDisk;
  if (!api?.tileCacheGet) return null;

  try {
    const bytes = await api.tileCacheGet(cacheId, z, x, y);
    if (!bytes || bytes.length === 0) return null;
    const url = URL.createObjectURL(new Blob([bytes as BlobPart]));
    rememberBlob(key, url);
    return url;
  } catch {
    return null;
  }
}

/**
 * `Accept` de navegador para requisições de imagem.
 *
 * Sem isso o `fetch` envia `Accept` curinga (asterisco) e o CDN do
 * OpenStreetMap **bloqueia** a requisição respondendo HTTP 200 com uma imagem
 * de erro ("Access blocked", cabeçalho `x-blocked`) — que o app acabava
 * exibindo e até salvando no cache. `Accept` é cabeçalho CORS-safelistado,
 * então não dispara preflight.
 */
const IMAGE_ACCEPT =
  'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8';

/** Baixa um tile da rede, salva no cache em disco e retorna a `blob:` URL. */
export async function fetchAndCacheTileBlobUrl(
  cacheId: string,
  z: number,
  x: number,
  y: number,
  url: string,
): Promise<string | null> {
  const response = await fetch(url, { mode: 'cors', headers: { Accept: IMAGE_ACCEPT } });
  if (!response.ok) return null;

  // Rede de segurança: mesmo com o Accept correto, se o provedor responder
  // com a imagem de bloqueio (HTTP 200 + `x-blocked`) descartamos — nunca
  // exibir nem gravar no cache. Fora do contexto `file://` o header pode não
  // ser legível via CORS; nesse caso a proteção principal é o Accept acima.
  if (response.headers.get('x-blocked')) return null;
  const buffer = await response.arrayBuffer();
  if (!buffer || buffer.byteLength === 0) return null;

  const bytes = new Uint8Array(buffer);
  const api = window.geodeskDisk;
  if (api?.tileCachePut) {
    void api.tileCachePut(cacheId, z, x, y, bytes);
  }

  const key = `${cacheId}:${z}/${x}/${y}`;
  const contentType = response.headers.get('content-type') || 'image/jpeg';
  const blobUrl = URL.createObjectURL(new Blob([bytes as BlobPart], { type: contentType }));
  rememberBlob(key, blobUrl);
  return blobUrl;
}
