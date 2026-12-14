export type LayerSourceKind =
  | 'shp'
  | 'geojson'
  | 'gpkg'
  | 'qgis'
  | 'arcgis'
  | 'arcgis-rest'
  | 'sample'
  | 'analysis';

export type BasemapId =
  | 'dark'
  | 'light'
  | 'osm'
  | 'satellite'
  | 'google_hybrid'
  | 'google_satellite'
  | 'google_streets'
  /** Imagem de satélite lida do disco (pasta de tiles ou .mbtiles) — não usa rede. */
  | 'offline_satellite';

/**
 * Fonte de imagem de satélite offline configurada pelo usuário.
 * O caminho é o único dado persistido (no projeto `.geodesk` e no
 * `localStorage`); nome, faixa de zoom e contagem são recalculados na abertura.
 */
export interface OfflineTilesRef {
  kind: 'folder' | 'mbtiles';
  path: string;
}

/** Informação completa da fonte offline, após a validação no disco. */
export interface OfflineTilesInfo extends OfflineTilesRef {
  /** Nome amigável (pasta escolhida ou nome do arquivo .mbtiles). */
  name: string;
  minZoom: number;
  maxZoom: number;
  /** Quantidade de tiles conhecida (pasta: arquivos; mbtiles: linhas). */
  tiles: number;
  /** Extensão dos arquivos de tile quando a fonte é uma pasta. */
  ext?: string;
  /** MIME type dos tiles (pasta: extensão; mbtiles: metadado `format`). */
  mime?: string;
}

export interface FieldDef {
  name: string;
  type: string;
}

/** Formato do ícone usado para feições de ponto. */
export type PointShape =
  | 'circle'
  | 'square'
  | 'diamond'
  | 'triangle'
  | 'triangle-down'
  | 'star'
  | 'hexagon'
  | 'pentagon'
  | 'cross'
  | 'x'
  | 'pin'
  | 'pin-outline'
  | 'pin-dot'
  | 'pin-solid'
  | 'bullseye';

/** Tabela externa ligada (Join) ou relacionada (Relate) à camada. */
export interface JoinedTable {
  /** Nome do arquivo da tabela. */
  name: string;
  /** Campo da camada usado como chave. */
  keyLayer: string;
  /** Campo da tabela usado como chave. */
  keyTable: string;
  /** Ligar (Join) agrega as colunas; Relacionar (Relate) mantém a tabela separada. */
  mode: 'join' | 'relate';
  /** Colunas agregadas à camada (somente Ligar). */
  fields: FieldDef[];
  /** Cabeçalhos da tabela (somente Relacionar). */
  headers?: string[];
  /** Linhas da tabela (somente Relacionar). */
  rows?: Record<string, string>[];
  /** Feições que têm registros na tabela. */
  matched: number;
}

/** Posição do rótulo em relação à feição de ponto. */
export type LabelPlacement =
  | 'top'
  | 'right'
  | 'bottom'
  | 'left'
  | 'top-right'
  | 'top-left'
  | 'bottom-right'
  | 'bottom-left'
  | 'center';

/** Rótulos das feições (ArcMap: Propriedades da Camada > Rótulos). */
export interface LabelStyle {
  enabled: boolean;
  /** Campo usado como texto do rótulo. */
  field: string;
  /** Cor do texto (hex ou rgba). */
  color: string;
  /** Família da fonte ("Arial", "Segoe UI" ou pilho completo). */
  fontFamily: string;
  fontSize: number;
  bold?: boolean;
  italic?: boolean;
  /** Máscara: contorno ao redor do texto (padrão: branco 92%). */
  haloColor?: string;
  /** Espessura da máscara em pixels (0 = sem máscara). */
  haloWidth?: number;
  /** Posicionamento do rótulo relativo ao ponto ('top', 'right', 'bottom', 'left', 'center'). */
  placement?: LabelPlacement;
}

export interface LayerStyle {
  strokeColor: string;
  fillColor: string;
  strokeWidth: number;
  pointRadius: number;
  /** Formato do ícone de ponto (padrão: círculo). */
  pointShape?: PointShape;
  /** Rótulos desenhados sobre as feições. */
  labels?: LabelStyle;
}

export interface LayerRecord {
  id: string;
  name: string;
  kind: LayerSourceKind;
  visible: boolean;
  opacity: number;
  crs: string;
  fields: FieldDef[];
  featureCount: number;
  geometryTypes: string[];
  style: LayerStyle;
  /** Tabela ligada/relacionada (ArcMap: "Ligar e Relacionar"). */
  join?: JoinedTable;
  error?: string;
  url?: string;
  sourceLabel?: string;
}

export type ToolId =
  | 'measure-distance'
  | 'measure-area'
  | 'region-select'
  | 'buffer'
  | 'intersect'
  | 'grid'
  | 'identify'
  | 'edit'
  | 'street-view'
  | null;

export type RightTab = 'attributes' | 'analysis' | 'report';
