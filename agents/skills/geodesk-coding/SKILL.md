---
name: GeoDesk Coding
description: Use para escrever ou revisar código no GeoDesk (novas features, IPC Electron, store Zustand, componentes React, importadores, análise espacial). Estabelece as convenções obrigatórias, o fluxo end-to-end de uma feature e os comandos de verificação.
---

# GeoDesk — Codificação

## Stack e comandos

- Electron 33 (processo principal em **`.cjs`/CommonJS**) + Vite 6 + React 18 + **TypeScript `strict`** + Zustand 5 + OpenLayers 10 + Turf 7.
- Sem framework de testes (`npm test` **não existe**) — verificação é manual/E2E.

```bash
npm run dev        # desenvolvimento (vite na 5173 + electron)
npm run typecheck  # tsc --noEmit  (obrigatório em toda mudança)
npm run build      # vite build    (obligatório antes de release)
node scripts/e2e.mjs   # suíte E2E Playwright+Electron (12 verificações)
```

## Estrutura

| Caminho | Papel |
|---|---|
| `src/App.tsx` | raiz: mapa, watchers de conexão, layout (titlebar/`DesktopHeader`/painéis/`StatusBar`) |
| `src/store.ts` | **store Zustand única** `useAppStore` + `uid()`, `nextLayerStyle()`, `layerPalette` |
| `src/types.ts` | tipos de domínio (`LayerRecord`, `BasemapId`, `ToolId`, `LayerStyle`…) |
| `src/types/*.d.ts` | tipagem das APIs do preload (`window.geodeskDisk`, `window.geodeskUpdate`) |
| `src/offline.ts` | detecção de conectividade |
| `src/analysis/` | geoprocessamento puro (buffer, intersect, join, measure, identify…) |
| `src/import/` · `src/export/` | loaders e exportadores; `export/projectManager.ts` = projeto `.geodesk` |
| `src/map/` | OpenLayers: `mapContext.ts` (singleton), `basemaps.ts`, `tileCache.ts`, `offlineTiles.ts` |
| `src/edit/editSession.ts` | edição OL (Draw/Modify/Select, undo/redo limite 30) |
| `src/styles/global.css` | **único** CSS (ver skill `geodesk-design`) |
| `electron/main.cjs` · `preload.cjs` | processo principal e context bridge |
| `scripts/` | `e2e-*.mjs`, `diag-*.mjs`, `release-win.mjs`, seletores em `scripts/lib/ui.mjs` |

## Fluxo end-to-end de uma feature (exemplo real: Buffer)

1. **Menu/atalho** → `DesktopHeader.tsx`: `onClick={() => { setActiveMenu(null); setRightTab('analysis'); setTool('buffer'); openRightPanel(); }}`
2. **Store** → `store.ts`: `setTool` (toggle), `setRightTab`, `openRightPanel` → re-render dos assinantes.
3. **UI** → `App.tsx` monta `<RightPanel/>` → `rightTab === 'analysis'` → `AnalysisTab` renderiza o card quando `tool === 'buffer'`.
4. **Execução** → `analysis/spatial.ts` lê feições (`getLayerGeoJSON`), processa com Turf, chama `registerAnalysisLayer` → `addGeoJSONLayer` (`mapContext.ts` ~731) → `state.addLayer(record)` + `registerVectorLayer`.
5. **Feedback** → `updateLayer(id, {featureCount, geometryTypes, fields})`, `zoomToLayer(id)`, `useAppStore.getState().setStatus('Buffer gerado: N feições')`.
6. **Ferramentas de mapa** seguem caminho paralelo: `store.tool` → componente headless `MapToolController.tsx` (renderiza `null`, montado uma vez no `App`) que arma/desarma interações OL.

## Convenções OBRIGATÓRIAS

1. **IPC**: canal sempre `geodesk:*` (`ipcMain.handle('geodesk:meu-recurso')` em `electron/main.cjs`). Eventos main→renderer via `sendToRenderer('geodesk:...')`.
2. **Renderer nunca toca `ipcRenderer`**: exponha no `electron/preload.cjs` via `contextBridge.exposeInMainWorld` — domínio em `window.geodeskDisk`, atualização em `window.geodeskUpdate`. Crie nova API de domínio só se não couber nas existentes.
3. **Toda API exposta é tipada** em `src/types/*.d.ts` com `interface Window { geodeskX?: GeodeskXApi }` (**opcional**) + JSDoc PT por método.
4. **Acesso com guard**: `window.geodeskDisk?.metodo?.(...)` e `if (!window.geodeskUpdate) {...}` — o app roda também no navegador (fallbacks: `downloadText` em `projectManager.ts`, `diskFiles.ts`).
5. **Estado só no `useAppStore`**: adicionar campo + tipo + action; mutação **imutável** `set((s) => ({...}))`; guard de no-op quando não muda (`s.x === novo ? {} : {x: novo}`); `isDirty: true` em alteração de projeto.
6. **Seletor por linha**: `const x = useAppStore((s) => s.x)` — um seletor por chamada, nunca desestruturar o objeto inteiro. Fora de React: `useAppStore.getState()`.
7. **Comentários JSDoc em português** (`/** ... */`) acima de toda exportação/função de domínio, explicando o *porquê*; `//` inline PT para decisões não óbvias.
8. **Erros**: módulos de domínio devolvem união discriminada `{ ok: true, ... } | { ok: false, error }` ou `{ ... } | { error: string }`; componentes usam `try/catch` + `err instanceof Error ? err.message : String(err)` + `setStatus('Erro ...: <msg>')`. Mensagens em **pt-BR**, orientadas ao usuário. IO opcional pode falhar calado (`catch { return null }`) quando quem chama decide o fallback.
9. **Feedback obrigatório**: toda ação do usuário termina em `useAppStore.getState().setStatus('...')`.
10. **Offline-aware**: antes de qualquer feature de rede, checar `useAppStore.getState().online` e devolver **mensagem explicativa** (nunca falha genérica) — referência: `DesktopHeader.tsx` ~256, `MapToolController.tsx` ~47.
11. **Mapa é singleton** em `map/mapContext.ts`: use `initMap`, `whenMapReady()`, `getMap()`, `setBasemap/syncBasemap` — nunca instancie `ol/Map` fora dele. Camadas novas só via `addGeoJSONLayer`; z-index é do `vectorRegistry` + `syncStoreOrder`.
12. **Effects**: sempre retornam cleanup, promessas com `void promise()`, listeners `window.*` removidos, flag `cancelled` quando há assíncrono.
13. **IDs e cores**: `uid('prefixo')` de `store.ts`; cor de camada por `nextLayerStyle(index)`.
14. **Nomenclatura**: pastas minúsculas (`analysis/`, `map/`), arquivos camelCase (`tileCache.ts`), componentes PascalCase (`LayerPanel.tsx`), exports `export default function NomePascalCase()`, botões com `type="button"`, props via `interface XxxProps`.
15. **Tipagem estrita**: `tsconfig` com `strict: true` e `include: ["src"]` — só `src/` é tipado (`electron/*.cjs` e `scripts/*.mjs` não).

## Testes/verificação

- Não há framework: cada teste é um `scripts/e2e-*.mjs` (Playwright `_electron`) ou `scripts/diag-*.mjs`, importando seletores de **`scripts/lib/ui.mjs`** (`SEL`, helpers) — não espalhe seletor hardcoded.
- Padrão: `check()/step()`, screenshot em `screenshots/`, `process.exit(1)` em falha.
- Rode `node scripts/e2e.mjs` para regressão ampla (inclui modo offline e console errors).
- **Antes de considerar pronto**: `npm run typecheck` → limpo; `npm run build` → ok; se mexer em UI, `npm run dev` e conferir visualmente (ver skill `geodesk-design`).

## Erros clássicos a evitar

- Adicionar dependência de CSS/UI nova (não existe infra de CSS Modules/styled).
- `import` de módulo que só existe no Electron sem checar `window.geodesk*` (quebra no navegador).
- Chamar `ol/Map` ou criar camada fora de `mapContext.ts`.
- Estado novo só em `useState` de componente quando outros precisam dele (vá para o store).
- Esquecer `setStatus`/mensagem offline ao final de uma ação.
- Teste com seletor próprio em vez de `scripts/lib/ui.mjs`.
