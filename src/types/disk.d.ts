/**
 * API exposta pelo preload (electron/preload.cjs) para completar um
 * shapefile: o usuário pode escolher só o .shp e os arquivos irmãos
 * (.dbf/.prj/.cpg) são lidos da mesma pasta no disco.
 */
interface GeodeskDiskApi {
  /** Caminho absoluto do arquivo selecionado no diálogo de arquivos. */
  pathForFile(file: File): string;
  /** Lê um arquivo irmão na pasta do shapefile; null quando não existe. */
  readSidecar(shpPath: string, ext: '.dbf' | '.prj' | '.cpg'): Promise<Uint8Array | null>;
  /**
   * Lê qualquer arquivo referenciado por um projeto (QGIS/ArcGIS).
   * `referencePath` pode ser absoluto ou relativo à pasta de `basePath`;
   * devolve null quando o arquivo não existe ou não é legível.
   */
  readRelated(
    basePath: string,
    referencePath: string,
  ): Promise<{ name: string; data: Uint8Array } | null>;
  /**
   * Arquivo que o Windows passou ao abrir o aplicativo (duplo clique ou
   * "Abrir com"); null quando o app foi aberto sem arquivo.
   */
  getStartupFile(): Promise<string | null>;
  /** Salva diretamente o conteúdo de texto em um arquivo no disco. */
  saveFile(filePath: string, content: string): Promise<boolean>;
  /** Abre o diálogo nativo do sistema para Salvar Como. */
  showSaveDialog(defaultName?: string): Promise<string | null>;
  /** Pergunta ao usuário se deseja salvar alterações antes de fechar o sistema. */
  confirmSaveBeforeClose(projectName?: string): Promise<'save' | 'dontsave' | 'cancel'>;
  /** Força o fechamento da janela do aplicativo sem nova interceptação. */
  forceClose(): Promise<void>;
  /** Fecha o aplicativo (passa pelo ciclo de verificação de alterações não salvas). */
  quit(): Promise<void>;
  /** Registra listener para pedidos de fechamento da janela (X ou Alt+F4). */
  onRequestClose?(callback: () => void): () => void;
  /** Registra listener para arquivos abertos enquanto o aplicativo já está em execução. */
  onOpenFile?(callback: (filePath: string) => void): () => void;

  // -------------------------------------------------------------------------
  // Mapa base de satélite offline (pasta de tiles {z}/{x}/{y} ou .mbtiles)
  // -------------------------------------------------------------------------

  /**
   * Abre o diálogo nativo para o usuário escolher a pasta de tiles ou o
   * arquivo `.mbtiles`. O processo principal já valida e devolve os
   * metadados; `null` quando o diálogo é cancelado.
   */
  pickOfflineTiles(): Promise<OfflineTilesProbe>;
  /** Revalida um caminho já configurado (abertura de projeto / início). */
  probeOfflineTiles(target: string): Promise<OfflineTilesProbe>;
  /** Lê os bytes de qualquer arquivo local (tiles da pasta e o .mbtiles). */
  readFile(filePath: string): Promise<Uint8Array | null>;

  // -------------------------------------------------------------------------
  // Cache automático e download de área para uso offline (mapas de satélite)
  // -------------------------------------------------------------------------
  tileCacheGet(basemapId: string, z: number, x: number, y: number): Promise<Uint8Array | null>;
  tileCachePut(basemapId: string, z: number, x: number, y: number, bytes: Uint8Array): Promise<boolean>;
  tileCacheStats(): Promise<{ tiles: number; bytes: number }>;
  tileCacheClear(): Promise<boolean>;
}

/**
 * Resultado da validação de uma fonte de tiles offline no disco.
 * Para `.mbtiles` só o caminho chega pronto: faixa de zoom e contagem são
 * lidas depois, quando o banco é aberto no renderer (sql.js).
 */
type OfflineTilesProbe =
  | {
      ok: true;
      kind: 'folder';
      path: string;
      name: string;
      ext: string;
      minZoom: number;
      maxZoom: number;
      tiles: number;
    }
  | { ok: true; kind: 'mbtiles'; path: string; name: string }
  | { ok: false; error: string };

interface Window {
  geodeskDisk?: GeodeskDiskApi;
}
