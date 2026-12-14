import { create } from 'zustand';
import type { BasemapId, LayerRecord, LayerStyle, OfflineTilesInfo, RightTab, ToolId } from './types';

export const layerPalette = [
  '#2563eb', // Royal Blue
  '#059669', // Forest Emerald
  '#d97706', // Warm Amber
  '#dc2626', // Crimson Red
  '#7c3aed', // Deep Violet
  '#0891b2', // Dark Teal
  '#c026d3', // Cartographic Fuchsia
  '#475569', // Slate
];

export function nextLayerStyle(index: number): LayerStyle {
  const c = layerPalette[index % layerPalette.length];
  return {
    strokeColor: c,
    fillColor: c + '33',
    strokeWidth: 1.8,
    pointRadius: 5,
  };
}

export function uid(prefix = 'id'): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Estado inicial de conectividade (navegador/Electron expõe `navigator.onLine`). */
function detectOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

interface AppState {
  layers: LayerRecord[];
  activeLayerId: string | null;
  basemapId: BasemapId;
  /**
   * Mapa base efetivamente desenhado no mapa. Pode diferir de `basemapId`
   * quando o app está offline: a preferência do usuário é preservada, mas o
   * mapa exibido vira o vetorial local. Fonte de verdade para os rótulos da UI.
   */
  effectiveBasemapId: BasemapId;
  /**
   * Conectividade com a internet. Quando `false` o app entra em **modo
   * offline**: o mapa base online é substituído pelo mapa vetorial local e as
   * ferramentas que dependem da rede (Street View, ArcGIS REST, atualizações)
   * são bloqueadas com uma mensagem explicativa.
   *
   * Fonte única de verdade para a UI *e* para a escolha do mapa base —
   * atualizada pelos eventos `online`/`offline` e por falhas consecutivas de
   * carregamento de tiles.
   */
  online: boolean;
  /**
   * Fonte de imagem de satélite offline (pasta de tiles `{z}/{x}/{y}` ou
   * `.mbtiles`). `null` enquanto o usuário não escolher — nesse caso o mapa
   * base "Satélite (Offline)" cai no mapa vetorial local.
   */
  offlineTiles: OfflineTilesInfo | null;
  tool: ToolId;
  rightTab: RightTab;
  rightPanelOpen: boolean;
  status: string;
  streetViewLocation: { lat: number; lon: number } | null;
  isDirty: boolean;
  setIsDirty: (dirty: boolean) => void;
  addLayer: (layer: LayerRecord) => void;
  removeLayer: (id: string) => void;
  updateLayer: (id: string, patch: Partial<LayerRecord>) => void;
  reorderLayer: (id: string, dir: -1 | 1) => void;
  moveLayerNear: (id: string, targetId: string, pos: 'above' | 'below') => void;
  bringLayerToFront: (id: string) => void;
  sendLayerToBack: (id: string) => void;
  setActiveLayer: (id: string | null) => void;
  setBasemap: (id: BasemapId) => void;
  setEffectiveBasemap: (id: BasemapId) => void;
  setOnline: (online: boolean) => void;
  setOfflineTiles: (info: OfflineTilesInfo | null) => void;
  setTool: (tool: ToolId) => void;
  setRightTab: (tab: RightTab) => void;
  setRightPanelOpen: (open: boolean) => void;
  openRightPanel: () => void;
  setStatus: (status: string) => void;
  setStreetViewLocation: (loc: { lat: number; lon: number } | null) => void;
}

export const useAppStore = create<AppState>((set, get) => ({
  layers: [],
  activeLayerId: null,
  basemapId: 'osm',
  effectiveBasemapId: detectOnline() ? 'osm' : 'light',
  online: detectOnline(),
  offlineTiles: null,
  tool: null,
  rightTab: 'attributes',
  rightPanelOpen: false,
  status: 'Pronto',
  streetViewLocation: null,
  isDirty: false,

  setIsDirty: (isDirty) => set({ isDirty }),

  addLayer: (layer) =>
    set((s) => ({
      layers: [...s.layers, layer],
      activeLayerId: layer.id,
      isDirty: true,
    })),

  removeLayer: (id) =>
    set((s) => ({
      layers: s.layers.filter((l) => l.id !== id),
      activeLayerId: s.activeLayerId === id ? null : s.activeLayerId,
      isDirty: true,
    })),

  updateLayer: (id, patch) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
      isDirty: true,
    })),

  reorderLayer: (id, dir) =>
    set((s) => {
      const idx = s.layers.findIndex((l) => l.id === id);
      if (idx < 0) return s;
      const target = idx + dir;
      if (target < 0 || target >= s.layers.length) return s;
      const layers = [...s.layers];
      const [item] = layers.splice(idx, 1);
      layers.splice(target, 0, item);
      return { layers, isDirty: true };
    }),

  // Reordenação por arrastar: posiciona `id` logo acima ('above') ou abaixo
  // ('below') de `targetId` na exibição do painel. A lista é mostrada invertida
  // (topo da pilha primeiro), então "acima" = índice maior = zIndex maior.
  moveLayerNear: (id, targetId, pos) =>
    set((s) => {
      if (id === targetId) return s;
      const from = s.layers.findIndex((l) => l.id === id);
      const hover = s.layers.findIndex((l) => l.id === targetId);
      if (from < 0 || hover < 0) return s;
      let insert = pos === 'above' ? hover + 1 : hover;
      const layers = [...s.layers];
      const [item] = layers.splice(from, 1);
      if (from < insert) insert -= 1;
      layers.splice(Math.max(0, Math.min(insert, layers.length)), 0, item);
      if (layers.every((l, i) => l === s.layers[i])) return s;
      return { layers, isDirty: true };
    }),

  // Traz a camada para o topo visual da pilha (maior z-index no mapa).
  bringLayerToFront: (id) =>
    set((s) => {
      const index = s.layers.findIndex((l) => l.id === id);
      if (index < 0 || index >= s.layers.length - 1) return s;
      const layers = [...s.layers];
      const [item] = layers.splice(index, 1);
      layers.push(item);
      return { layers, isDirty: true };
    }),

  // Envia a camada para o fundo da pilha (dados ficam por cima, como no ArcMap).
  sendLayerToBack: (id) =>
    set((s) => {
      const index = s.layers.findIndex((l) => l.id === id);
      if (index <= 0) return s;
      const layers = [...s.layers];
      const [item] = layers.splice(index, 1);
      layers.unshift(item);
      return { layers, isDirty: true };
    }),

  setActiveLayer: (id) => set({ activeLayerId: id }),
  setBasemap: (id) =>
    set((s) => ({
      basemapId: id,
      isDirty: s.layers.length > 0 ? true : s.isDirty,
    })),
  setEffectiveBasemap: (id) =>
    set((s) => (s.effectiveBasemapId === id ? {} : { effectiveBasemapId: id })),
  setOnline: (online) => set((s) => (s.online === online ? {} : { online })),
  setOfflineTiles: (info) => set({ offlineTiles: info }),
  setTool: (tool) =>
    set((s) => ({
      tool: tool === null ? null : s.tool === tool ? null : tool,
    })),
  setRightTab: (tab) => set({ rightTab: tab }),
  setRightPanelOpen: (open) => set({ rightPanelOpen: open }),
  // Exibe o Inspetor Lateral quando ele estiver fechado. Usado pelas opções que
  // mostram resultado no painel (Buffer, Interseção, Grade Cartográfica e
  // Tabela de Atributos), garantindo que o usuário veja a resposta da ação.
  openRightPanel: () => set((s) => (s.rightPanelOpen ? s : { rightPanelOpen: true })),
  setStatus: (status) => set({ status }),
  setStreetViewLocation: (loc) => set({ streetViewLocation: loc }),
}));
