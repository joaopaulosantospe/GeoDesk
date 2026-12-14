import { setBasemap as setMapBasemap, syncBasemap } from './mapContext';
import { closeMbtiles, openMbtiles } from '../import/mbtiles';
import { useAppStore } from '../store';
import type { OfflineTilesInfo, OfflineTilesRef } from '../types';

// `OfflineTilesProbe` é um tipo global declarado em src/types/disk.d.ts (mesmo
// contrato exposto pelo preload).

/**
 * Configuração do mapa base **Satélite (Offline)**.
 *
 * O usuário aponta uma pasta de tiles `{z}/{x}/{y}` ou um arquivo `.mbtiles`;
 * o processo principal valida o caminho e o renderer monta a fonte de tiles
 * (`./offlineTileSource.ts`). A escolha fica gravada no `localStorage` e no
 * projeto `.geodesk`, então volta sozinha na próxima abertura.
 */

const STORAGE_KEY = 'geodesk.offlineTiles';

// ---------------------------------------------------------------------------
// Persistência (sessão atual)
// ---------------------------------------------------------------------------

/** Caminho guardado na última sessão; null quando nunca houve escolha. */
export function readStoredOfflineTiles(): OfflineTilesRef | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OfflineTilesRef>;
    if (
      parsed &&
      (parsed.kind === 'folder' || parsed.kind === 'mbtiles') &&
      typeof parsed.path === 'string' &&
      parsed.path.trim() !== ''
    ) {
      return { kind: parsed.kind, path: parsed.path };
    }
  } catch {
    // localStorage indisponível ou valor corrompido — começa do zero.
  }
  return null;
}

function rememberOfflineTiles(ref: OfflineTilesRef | null): void {
  try {
    if (ref) localStorage.setItem(STORAGE_KEY, JSON.stringify(ref));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sem armazenamento persistente: a escolha vale só nesta sessão.
  }
}

/** Esquece a fonte configurada (usado quando o arquivo/pasta sumiu do disco). */
export function forgetOfflineTiles(): void {
  rememberOfflineTiles(null);
  closeMbtiles();
  useAppStore.getState().setOfflineTiles(null);
}

// ---------------------------------------------------------------------------
// Escolha e revalidação
// ---------------------------------------------------------------------------

/** Abre o diálogo nativo e ativa a fonte escolhida como mapa base. */
export async function pickOfflineTilesSource(): Promise<boolean> {
  const api = window.geodeskDisk;
  if (!api?.pickOfflineTiles) {
    useAppStore
      .getState()
      .setStatus('Escolha de satélite offline disponível apenas no aplicativo desktop.');
    return false;
  }
  const probe = await api.pickOfflineTiles();
  if (!probe) return false; // diálogo cancelado
  return await applyProbe(probe, true);
}

/** Revalida um caminho já conhecido sem forçar a troca de mapa base. */
export async function configureOfflineTiles(path: string): Promise<boolean> {
  const api = window.geodeskDisk;
  if (!api?.probeOfflineTiles) return false;
  const probe = await api.probeOfflineTiles(path);
  return await applyProbe(probe, false);
}

/** Restaura a fonte escolhida na sessão anterior (abertura do app). */
export async function restoreOfflineTiles(): Promise<void> {
  const ref = readStoredOfflineTiles();
  if (!ref) return;
  const ok = await configureOfflineTiles(ref.path);
  if (!ok) {
    useAppStore
      .getState()
      .setStatus('Satélite offline não encontrado — o caminho salvo não pôde ser aberto.');
  }
}

async function applyProbe(probe: OfflineTilesProbe, activate: boolean): Promise<boolean> {
  const store = useAppStore.getState();
  if (!probe.ok) {
    store.setStatus(`Satélite offline indisponível — ${probe.error}`);
    return false;
  }

  const info = await materialize(probe);
  if (!info) return false;

  store.setOfflineTiles(info);
  rememberOfflineTiles({ kind: info.kind, path: info.path });

  if (activate) {
    store.setBasemap('offline_satellite');
    setMapBasemap('offline_satellite');
  } else {
    syncBasemap();
  }

  store.setStatus(
    `Satélite offline pronto: ${info.name} — ${info.tiles} tiles, z${info.minZoom}–${info.maxZoom}.`,
  );
  return true;
}

/** Converte o resultado do processo principal no formato completo do renderer. */
async function materialize(probe: OfflineTilesProbe): Promise<OfflineTilesInfo | null> {
  const store = useAppStore.getState();
  if (!probe.ok) return null;

  if (probe.kind === 'folder') {
    closeMbtiles();
    return {
      kind: 'folder',
      path: probe.path,
      name: probe.name,
      ext: probe.ext,
      minZoom: probe.minZoom,
      maxZoom: probe.maxZoom,
      tiles: probe.tiles,
      mime: mimeFromExtension(probe.ext),
    };
  }

  const api = window.geodeskDisk;
  const bytes = api?.readFile ? await api.readFile(probe.path) : null;
  if (!bytes) {
    store.setStatus(`Não foi possível ler o arquivo ${probe.path}.`);
    return null;
  }

  const opened = await openMbtiles(bytes, probe.path);
  if (!opened.ok) {
    store.setStatus(opened.error);
    return null;
  }

  return {
    kind: 'mbtiles',
    path: probe.path,
    name: opened.info.name,
    minZoom: opened.info.minZoom,
    maxZoom: opened.info.maxZoom,
    tiles: opened.info.tiles,
    mime: mimeFromFormat(opened.info.format),
  };
}

// ---------------------------------------------------------------------------
// MIME type dos tiles
// ---------------------------------------------------------------------------

const EXT_MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

function mimeFromExtension(ext: string | undefined): string {
  const key = (ext ?? '').toLowerCase();
  return EXT_MIME[key.startsWith('.') ? key : `.${key}`] ?? 'image/png';
}

function mimeFromFormat(format: string): string {
  const value = (format ?? '').toLowerCase();
  if (value === 'jpg' || value === 'jpeg') return 'image/jpeg';
  if (value === 'webp') return 'image/webp';
  if (value === 'gif') return 'image/gif';
  return 'image/png';
}
