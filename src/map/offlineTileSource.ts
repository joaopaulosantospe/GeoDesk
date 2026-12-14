import XYZ from 'ol/source/XYZ.js';
import { createXYZ } from 'ol/tilegrid.js';
import type ImageTile from 'ol/ImageTile.js';
import type { TileCoord } from 'ol/tilecoord.js';
import { readMbtilesTile } from '../import/mbtiles';
import type { OfflineTilesInfo } from '../types';

/**
 * Fonte de imagem de satélite lida **do disco** — nenhuma requisição de rede.
 *
 * Aceita os dois formatos que o processo principal consegue validar:
 *   • pasta de tiles no padrão `{z}/{x}/{y}.png` (gdal2tiles, QGIS, MapTiler);
 *   • arquivo `.mbtiles` (banco SQLite já aberto pelo renderer).
 *
 * Como não existe URL HTTP, cada tile é resolvido por leitura direta (IPC no
 * caso da pasta, consulta pontual no caso do MBTiles) e o resultado vira uma
 * `blob:` URL — mesmo origin do documento, portanto **não contamina** o canvas
 * do mapa (essencial para a exportação PNG/PDF funcionar).
 *
 * O `tileUrlFunction` devolve um esquema sintético `geodesk-offline://z/x/y`
 * só para transportar a coordenada até o `tileLoadFunction`.
 */

const SCHEME = 'geodesk-offline';

/** Quantidade de tiles (já convertidos em blob URL) mantidos em memória. */
const TILE_CACHE_LIMIT = 400;
/** Limite de tiles ausentes memorizados — evita crescimento sem fim. */
const MISSING_LIMIT = 5000;

let cachedSource: XYZ | null = null;
let cachedKey = '';

/** `z/x/y` → blob URL do tile já lido (evita reler ao panear). */
const tileUrls = new Map<string, string>();
/** `z/x/y` que não existe no disco (evita repetir a leitura que falhou). */
const missing = new Set<string>();

/** Imagem 256×256 transparente usada onde não há tile (nada a desenhar). */
let transparentUrl: string | null = null;

/**
 * Devolve (reutilizando) a fonte de tiles offline para a fonte configurada.
 * Trocar de pasta/.mbtiles invalida o cache anterior.
 */
export function getOfflineTileSource(info: OfflineTilesInfo): XYZ {
  const key = `${info.kind}:${info.path}:${info.ext ?? ''}`;
  if (cachedSource && cachedKey === key) return cachedSource;

  clearOfflineTileSource();

  cachedKey = key;
  cachedSource = new XYZ({
    projection: 'EPSG:3857',
    // Grade XYZ padrão (mundo EPSG:3857, tiles de 256 px) até o zoom da fonte.
    tileGrid: createXYZ({ minZoom: 0, maxZoom: Math.max(0, info.maxZoom) }),
    tileUrlFunction: (tileCoord: TileCoord) =>
      tileCoord ? `${SCHEME}://${tileCoord[0]}/${tileCoord[1]}/${tileCoord[2]}` : undefined,
    tileLoadFunction: (tile, src) => {
      void loadTile(tile as ImageTile, src, info);
    },
    // Sem wrapX: fora da área coberta não há tile a repetir no outro lado do mundo.
    wrapX: false,
    attributions: `Satélite offline — ${info.name}`,
  });

  return cachedSource;
}

/** Descarta a fonte e libera as blob URLs em memória. */
export function clearOfflineTileSource(): void {
  for (const url of tileUrls.values()) URL.revokeObjectURL(url);
  tileUrls.clear();
  missing.clear();
  cachedSource = null;
  cachedKey = '';
}

/** Lê um tile do disco e o injeta na imagem do OpenLayers. */
async function loadTile(tile: ImageTile, src: string, info: OfflineTilesInfo): Promise<void> {
  // `ImageTile` sempre guarda um `HTMLImageElement`; o tipo base do OpenLayers
  // devolve uma união mais ampla, então o estreitamos aqui.
  const image = tile.getImage() as HTMLImageElement | null;
  if (!image) return;

  const coord = parseCoord(src);
  if (!coord) {
    image.src = transparent();
    return;
  }

  const [z, x, y] = coord;

  // Fora da faixa de zoom disponível: nada a ler, devolve tile vazio.
  if (z < info.minZoom || z > info.maxZoom) {
    image.src = transparent();
    return;
  }

  const key = `${z}/${x}/${y}`;
  if (missing.has(key)) {
    image.src = transparent();
    return;
  }
  const cached = tileUrls.get(key);
  if (cached) {
    image.src = cached;
    return;
  }

  let bytes: Uint8Array | null = null;
  try {
    bytes = info.kind === 'mbtiles' ? readMbtilesTile(z, x, y) : await readFolderTile(info, z, x, y);
  } catch {
    bytes = null;
  }

  if (!bytes || bytes.length === 0) {
    rememberMissing(key);
    image.src = transparent();
    return;
  }

  const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: info.mime ?? 'image/png' }));
  rememberTile(key, url);

  try {
    image.src = url;
  } catch {
    // A imagem foi descartada enquanto o tile era lido — nada a fazer.
  }
}

async function readFolderTile(
  info: OfflineTilesInfo,
  z: number,
  x: number,
  y: number,
): Promise<Uint8Array | null> {
  const api = window.geodeskDisk;
  if (!api?.readFile) return null;
  const root = info.path.replace(/[\\/]+$/, '');
  const ext = info.ext && info.ext.startsWith('.') ? info.ext : `.${info.ext ?? 'png'}`;
  return await api.readFile(`${root}/${z}/${x}/${y}${ext}`);
}

function rememberTile(key: string, url: string): void {
  if (tileUrls.size >= TILE_CACHE_LIMIT) {
    const oldest = tileUrls.keys().next().value;
    if (oldest !== undefined) {
      URL.revokeObjectURL(tileUrls.get(oldest)!);
      tileUrls.delete(oldest);
    }
  }
  tileUrls.set(key, url);
}

function rememberMissing(key: string): void {
  if (missing.size >= MISSING_LIMIT) missing.clear();
  missing.add(key);
}

function parseCoord(src: string): [number, number, number] | null {
  if (!src.startsWith(`${SCHEME}://`)) return null;
  const parts = src.slice(SCHEME.length + 3).split('/');
  if (parts.length !== 3) return null;
  const [z, x, y] = parts.map(Number);
  if (!Number.isFinite(z) || !Number.isFinite(x) || !Number.isFinite(y)) return null;
  return [z, x, y];
}

/** Data URL de um PNG transparente — tile "sem imagem" que o OL desenha vazio. */
function transparent(): string {
  if (transparentUrl) return transparentUrl;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 256;
    transparentUrl = canvas.toDataURL('image/png');
  } catch {
    transparentUrl = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  }
  return transparentUrl;
}
