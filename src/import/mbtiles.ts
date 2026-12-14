/**
 * Leitor de MBTiles (`.mbtiles`) — banco SQLite no padrão OSM/TMS que guarda
 * a imagem de satélite em uma tabela única `tiles (zoom_level, tile_column,
 * tile_row, tile_data)`.
 *
 * O arquivo é aberto com o sql.js compartilhado (`./sqlEngine.ts`, o mesmo
 * usado pelo GeoPackage) e permanece em memória enquanto a fonte offline
 * estiver configurada, para que cada tile seja lido por consulta pontual.
 *
 * Atenção ao eixo Y: MBTiles usa a convenção **TMS** (origem embaixo), enquanto
 * o OpenLayers/Google usa **XYZ** (origem em cima) — a conversão é
 * `tms = 2^z - 1 - y`.
 */

import { getSqlEngine, type SqlDatabase, type SqlValue } from './sqlEngine';

export interface MbtilesInfo {
  name: string;
  minZoom: number;
  maxZoom: number;
  tiles: number;
  /** `format` do metadado: png | jpg | webp | pbf … */
  format: string;
}

export type MbtilesOpenResult =
  | { ok: true; info: MbtilesInfo }
  | { ok: false; error: string };

interface OpenMbtiles {
  db: SqlDatabase;
  info: MbtilesInfo;
}

let opened: OpenMbtiles | null = null;

export function isMbtilesFile(fileName: string): boolean {
  return /\.mbtiles$/i.test(fileName);
}

/** Abre (ou reabre) um MBTiles já lido do disco. Fecha a fonte anterior. */
export async function openMbtiles(
  bytes: Uint8Array,
  filePath: string,
): Promise<MbtilesOpenResult> {
  closeMbtiles();

  const engine = await getSqlEngine();
  let db: SqlDatabase;
  try {
    db = new engine.Database(bytes);
  } catch {
    return { ok: false, error: 'Não foi possível abrir o arquivo como banco SQLite/MBTiles.' };
  }

  try {
    if (!tableExists(db, 'tiles')) {
      db.close();
      return { ok: false, error: 'O arquivo não é um MBTiles válido (tabela "tiles" ausente).' };
    }

    const metadata = readMetadata(db);
    const format = (metadata.format ?? '').toLowerCase();

    if (format === 'pbf' || format === 'mvt') {
      db.close();
      return {
        ok: false,
        error:
          'Este .mbtiles contém dados vetoriais (pbf/mvt). Escolha um MBTiles de imagem (raster) ou uma pasta de tiles PNG/JPG.',
      };
    }

    const range = query(db, 'SELECT MIN(zoom_level), MAX(zoom_level), COUNT(*) FROM tiles');
    const minZoom = numberOr(range[0]?.[0], 0);
    const maxZoom = numberOr(range[0]?.[1], 0);
    const tiles = numberOr(range[0]?.[2], 0);

    if (tiles === 0) {
      db.close();
      return { ok: false, error: 'O MBTiles está vazio (nenhum tile armazenado).' };
    }

    const info: MbtilesInfo = {
      name: metadata.name?.trim() || basename(filePath, '.mbtiles'),
      minZoom,
      maxZoom,
      tiles,
      format: format || 'desconhecido',
    };

    opened = { db, info };
    return { ok: true, info };
  } catch (error) {
    db.close();
    return { ok: false, error: `Falha ao ler o MBTiles: ${message(error)}` };
  }
}

/** Lê um tile. `x`/`y` vêm em convenção XYZ (OpenLayers) — converte para TMS. */
export function readMbtilesTile(zoom: number, x: number, y: number): Uint8Array | null {
  if (!opened) return null;
  const tmsRow = 2 ** zoom - 1 - y;
  const rows = query(
    opened.db,
    `SELECT tile_data FROM tiles
      WHERE zoom_level = ${Math.trunc(zoom)}
        AND tile_column = ${Math.trunc(x)}
        AND tile_row = ${Math.trunc(tmsRow)}
      LIMIT 1`,
  );
  const value = rows[0]?.[0];
  return value instanceof Uint8Array && value.length > 0 ? value : null;
}

export function getMbtilesInfo(): MbtilesInfo | null {
  return opened?.info ?? null;
}

export function closeMbtiles(): void {
  if (!opened) return;
  try {
    opened.db.close();
  } catch {
    // Banco já fechado — nada a fazer.
  }
  opened = null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function tableExists(db: SqlDatabase, name: string): boolean {
  const rows = query(db, `SELECT name FROM sqlite_master WHERE type IN ('table','view') AND name = '${name}'`);
  return rows.length > 0;
}

function readMetadata(db: SqlDatabase): Record<string, string> {
  const rows = query(db, 'SELECT name, value FROM metadata');
  const out: Record<string, string> = {};
  for (const row of rows) {
    const [key, value] = row;
    if (typeof key === 'string' && typeof value === 'string') out[key.toLowerCase()] = value;
  }
  return out;
}

function query(db: SqlDatabase, sql: string): SqlValue[][] {
  try {
    return db.exec(sql)[0]?.values ?? [];
  } catch {
    return [];
  }
}

function numberOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function basename(filePath: string, suffix = ''): string {
  const parts = filePath.split(/[/\\]/);
  const last = parts[parts.length - 1] || filePath;
  return suffix && last.toLowerCase().endsWith(suffix.toLowerCase())
    ? last.slice(0, -suffix.length)
    : last;
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
