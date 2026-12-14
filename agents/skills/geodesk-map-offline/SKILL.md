---
name: GeoDesk Mapa & Offline
description: Use para mexer no mapa OpenLayers, mapas base, cache de tiles, modo offline, detecção de conexão, mapa base Satélite (Offline) via pasta {z}/{x}/{y} ou .mbtiles. Explica o singleton mapContext, a matriz de decisão syncBasemap e os invariantes (TMS/XYZ, crossOrigin, zIndex).
---

# GeoDesk — Mapa, Cache e Offline

## Peças

| Arquivo | Papel |
|---|---|
| `src/map/mapContext.ts` (~857 l.) | **singleton** do mapa OL: camadas, basemap, registro de camadas vetoriais, detector de falhas |
| `src/map/basemaps.ts` | tabela de mapas base + flags `online`, `needsSetup` |
| `src/map/tileCache.ts` | cache em disco dos tiles **online** (`userData/tile-cache/<id>/<z>/<x>/<y>.tile`) |
| `src/map/offlineTileSource.ts` | fonte OL do **Satélite (Offline)** (pasta ou `.mbtiles` → `blob:`) |
| `src/map/offlineTiles.ts` | escolha/validação/persistência da fonte offline (`localStorage 'geodesk.offlineTiles'`) |
| `src/offline.ts` | detector de conectividade (eventos `online`/`offline`) |
| `src/import/mbtiles.ts` + `sqlEngine.ts` | leitor `.mbtiles` (sql.js WASM inline) |
| `electron/main.cjs` L124–378 | validação no processo principal + IPC `geodesk:pick/probe-offline-tiles`, `read-file`, `tile-cache-*` |

## Singleton do mapa — regras

- Nunca crie `new ol/Map` fora de `mapContext.ts`. Use `initMap(container)` (idempotente), `whenMapReady()`, `getMap()`.
- Duas variáveis de basemap: **`requestedBasemap`** (preferência do usuário — *nunca* alterada pelo offline) e **`currentBasemap`/`effectiveBasemapId`** (o que está desenhado). Nunca troque uma pela outra.
- Camadas novas só via **`addGeoJSONLayer(opts)`** (~L731) → `updateLayer(id, {featureCount, geometryTypes, fields})` → `zoomToLayer(id)`. O `vectorRegistry` + `syncStoreOrder` cuida do z-index (`zIndex = 10 + índice`).

## Escala de zIndex das camadas OL

```
contextLayer −1  <  basemapLayer 0 = labelsLayer 0  <  graticule 1
  <  camadas de dados (10 + i)  <  selectionLayer 1000 (declutter:false)
```
O `contextLayer` (países/estados do Brasil, de `public/samples/*.geojson`) fica **atrás** dos tiles de propósito: é o "mapa vetorial local de emergência" que aparece pelos buracos dos tiles transparentes quando offline.

## Mapas base (`basemaps.ts`)

| id | online | Observação |
|---|---|---|
| `dark` / `light` | não | sem `url`; desenhados por `contextLayer` + cor do viewport |
| `offline_satellite` | não | `needsSetup: true` — sem fonte escolhida cai no fallback local |
| `google_hybrid/satellite/streets` | sim | `mt1.google.com/vt/lyrs=y|s|m`, maxZoom 20 |
| `satellite` (Esri) | sim | URL **`{z}/{y}/{x}`** (ordem invertida!) + `overlayUrl` de referência |
| `osm` | sim | maxZoom 19 |

## Matriz de decisão — `syncBasemap()` (mapContext ~L237)

```
wantsOnline            = def.online && def.url
canShowOnline          = wantsOnline && store.online && !onlineSourceBroken
canShowCachedOffline   = wantsOnline && !canShowOnline && def.url
canShowOfflineTiles    = requested === 'offline_satellite' && store.offlineTiles !== null
useFallback            = offline_satellite && !canShowOfflineTiles   → localFallback()
```
Depois: `setEffectiveBasemap(id)`, cor do viewport (`#0a0c10` p/ `dark|offline_satellite`, senão `#f8fafc`), decisão de fonte, labels só se houver `overlayUrl`, `contextLayer.setVisible(!showingFullBasemap)`.

**Nunca faça `setBasemap(id)` em resposta ao modo offline** — altere apenas a exibição; a preferência restaura sozinha.

## Fluxos essenciais

**(a) Tile online com cache** — `tileLoadFunction` (L311): hit no LRU de memória (500) → `blob:`; miss → IPC `geodesk:tile-cache-get`; miss + online → `fetch(url, {mode:'cors'})` + `tileCachePut` *fire-and-forget* → `blob:`; miss + offline → **PNG transparente**; falha em modo online → `imageTile.setState(3)` (erro).

**(b) Queda de rede** — detector duplo: eventos do sistema (`offline.ts`) **e** 6 falhas de tile seguidas (`TILE_FAILURE_LIMIT = 6`, L59) → `store.setOnline(false)` → `syncBasemap()` (passa a ler só do cache) → `scheduleOfflineRetry()` a cada **45 s**. Volta: evento `online` ou retry → `resetTileHealth()` + `syncBasemap()` → status "Conexão restabelecida…".

**(c) Satélite (Offline)** — `DesktopHeader.handleBasemapSelect` (se `offline_satellite` sem fonte → `pickOfflineTilesSource()` e **retorna**) → IPC `geodesk:pick-offline-tiles` (diálogo pasta ou `.mbtiles`) → `probeOfflineTiles` valida no processo principal (subpastas numéricas / magic `SQLite format 3`) → `materialize` monta `OfflineTilesInfo` → persiste **caminho** no `localStorage` + `store.setOfflineTiles` → ativa → `getOfflineTileSource(info)` lê bytes → `Blob{mime}` → `image.src`. Na abertura, `restoreOfflineTiles()` revalida (`App.tsx`).

**(d) Conexão na UI** — `App.tsx` monta `startConnectivityWatcher` (reseta saúde do tile + `syncBasemap`); `StatusBar` mostra selo `Sem conexão`; ferramentas de rede checam `getState().online` e avisam.

## Invariantes (quebrar = bug sutil)

1. **Y TMS vs XYZ**: `.mbtiles` é TMS → conversão obrigatória `tmsRow = 2^z − 1 − y` (`mbtiles.ts:103`). Pasta de tiles é lida **sem inversão** (XYZ, origem em cima) — `gdal2tiles` padrão gera TMS (usar `--xyz`).
2. **Ordem dos placeholders**: Esri = `{z}/{y}/{x}`; Google/OSM = `{z}/{x}/{y}`.
3. **`crossOrigin: 'anonymous'`** em toda fonte online (sem isso o `canvas.toBlob` do PNG/PDF fica *tainted*). Fontes offline usam **`blob:` (mesmo origin)** de propósito.
4. **Miss = PNG transparente, não erro** (exceto modo online, que usa `TileState.ERROR` para alimentar o detector).
5. **Preferência × exibição**: `store.basemapId` intocada pelo offline.
6. **Limites**: 6 falhas · retry 45 s · LRU 500 (online) / 400 (offline) / 5000 ausentes / 4000 pastas X na contagem.
7. **Cache**: `basemapId` sanitizado p/ `[a-zA-Z0-9_-]`, z/x/y ≥ 0; labels usam `cacheId = ${id}_labels`.
8. **Só raster offline**: `.mbtiles` `pbf/mvt` é recusado; precisa da tabela `tiles` com linhas. O DB fica aberto em memória → sempre `closeMbtiles()` ao trocar/esquecer.
9. **Projeto**: `.geodesk` guarda só `offlineTiles: {kind, path}` (sem dados) e geometrias em EPSG:4326.

## Ao mexer aqui

- [ ] `npm run typecheck` + `npm run build`.
- [ ] `node scripts/e2e.mjs` — cobre basemaps e **modo offline completo** (L225–303: selo, bloqueio do Street View, restauração).
- [ ] Teste manual `npm run dev`: trocar basemaps online/offline, escolher Satélite (Offline) (pasta e `.mbtiles`), simular offline (DevTools → Network offline), conferir volta automática.
- [ ] Se criar UI nova de cache (hoje `tileCacheStats`/`tileCacheClear` **existem no preload mas não têm botão**), seguir a skill `geodesk-design`.
