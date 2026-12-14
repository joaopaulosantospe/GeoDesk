---
name: GeoDesk Formatos
description: Use para adicionar ou alterar formatos de importação/exportação do GeoDesk (shapefile, GeoJSON, GeoPackage, QGIS, MXD, ArcGIS REST, MBTiles, amostras), associações do Windows, exportadores (Excel/CSV/KML/PNG/PDF) ou o projeto .geodesk.
---

# GeoDesk — Formatos (importação, exportação, projeto)

## Importação — loaders (`src/import/`)

| Arquivo | Formato | Pontos-chave |
|---|---|---|
| `externalFile.ts` | **roteador** de arquivo vindo do Explorer/CLI | `STARTUP_EXTENSIONS` (L16), `openPathFromDisk` (L28) com `switch` por extensão |
| `shpLoader.ts` | Shapefile | casa `.shp+.dbf+.prj+.cpg` por nome-base; sidecars ausentes via IPC `geodesk:read-sidecar`; `.prj` → `proj4.defs('geodesk:prj')`; `.cpg` define encoding (**default windows-1252**) |
| `geojsonLoader.ts` | GeoJSON | exige `FeatureCollection`; CRS default `EPSG:4326` |
| `gpkgLoader.ts` | GeoPackage | valida `gpkg_contents` + `gpkg_geometry_columns`; BLOB decodificado por `wkb.ts`; CRS EPSG ou WKT |
| `qgisProject.ts` | `.qgs`/`.qgz` | `.qgz` descompacta com JSZip; resolve `datasource` relativo à pasta do projeto; `PROVIDER_HINTS` = provedores NÃO suportados (postgres/wms/wfs…) |
| `mxdProject.ts` | `.mxd` (ArcMap) | OLE binário → extrai caminhos (UTF-16LE + Latin1) por regex e delega aos loaders |
| `arcgisRest.ts` | ArcGIS REST | `PAGE_SIZE 2000`, `MAX_FEATURES 20000`; precisa de internet (mensagem offline) |
| `mbtiles.ts` + `sqlEngine.ts` | `.mbtiles` | **raster apenas** (rejeita `pbf/mvt`); ver skill `geodesk-map-offline` |
| `samples.ts` | amostras embutidas | `${BASE_URL}samples/<id>.geojson` |
| `tableJoin.ts`, `diskFiles.ts`, `wkb.ts` | join, ponte de disco, WKB | apoio |

Fluxo padrão de camada: loader → **`addGeoJSONLayer`** (`mapContext.ts` ~731) → `deriveFeatureMeta`/`updateLayer` → `zoomToLayer` → `setStatus('...')`.

## Novo formato = alterar **5 pontos em sincronia**

Não existe registry/plugin — os formatos estão fixados nestes lugares:

1. **Diálogos de arquivo**: `DesktopHeader.tsx` (~L532–545) — `accept` + handler (`handleShpUpload`, `handleGeoJsonUpload`, `handleGpkgUpload`, `handleQgisUpload`, `handleMxdUpload`) e imports dos loaders (~L59–66).
2. **Barra de importação**: `ImportTools.tsx` (~L145–180) — inputs `accept`, botões, ArcGIS (L183–247), amostras (L249–274).
3. **Drag & drop**: `DragDropOverlay.tsx` (~L51–95) — lista de extensões **e ordem de prioridade** (`.geodesk` > `.mxd` > `.qgs/.qgz` > `.gpkg` > `.shp` > `.geojson/.json`).
4. **Abertura pelo Explorer/CLI**: `externalFile.ts:16` **e** `electron/main.cjs:631` (`STARTUP_EXTENSIONS` — **duas listas**).
5. **Associações no registro Windows**: `installer.iss` (~L82–113, tarefa `fileassoc`) e `electron/registerAssoc.cjs` (roda a cada boot, só regrava se mudou; `.mxd` é propositalmente **não** registrado — devolvido ao ArcMap).

Mais: adicionar `LayerSourceKind` em `src/types.ts` (L1–9) se a origem for nova.

## IPC de disco usada pelos loaders

| Canal | Uso |
|---|---|
| `geodesk:read-sidecar` | irmãos do `.shp` — whitelist `SIDECAR_EXTS = ['.dbf','.prj','.cpg']` |
| `geodesk:read-related` | caminho relativo ao `basePath` do projeto/referência |
| `geodesk:read-file` | bytes de qualquer arquivo local (offline tiles, `.mbtiles`) |
| `geodesk:save-file` / `show-save-dialog` | gravar `.geodesk` |

## Exportação (`src/export/`)

| Módulo | Formato | Nota |
|---|---|---|
| `download.ts` | base | **tudo** via `<a download>` + `blob:` (revoga em 1,5 s) — sem diálogo nativo |
| `excelExport.ts` | `.xlsx` (ExcelJS) | `shouldExcludeExportField` ignora `geometry, objectid, fid, fid_1, join_count, shapename, oid, oid_1, pagename, pagenumber` |
| `csvExport.ts` | `.csv` | reutiliza os helpers de campo do Excel |
| `kmlExport.ts` | `.kml`/`.kmz` (JSZip) | cor KML no formato **AABBGGRR**; `slug()` sem acentos |
| `geojsonExport.ts` | GeoJSON 4326 | via `getLayerGeoJSON` |
| `pngExport.ts` | PNG | `composeMapCanvas`: espera `whenRendered()`, empilha **todos** os `<canvas>` do viewport sobre `backgroundColor` |
| `pdfReport.ts` | PDF (jsPDF) | reusa `composeMapCanvas` + `computeLayerStats` |
| `projectManager.ts` | `.geodesk` | ver abaixo |

## Projeto `.geodesk` (`export/projectManager.ts`)

- `GeoDeskProject` (L16–34): `format: 'geodesk-project'`, `version: 1`, `name`, `savedAt`, `mapView{center,zoom}`, `basemapId`, **`offlineTiles?: {kind, path}`** (só o caminho), `activeLayerId`, `layers[]`.
- Cada camada serializa o `LayerRecord` **inteiro** (estilo, opacidade, join) + `geojson` **sempre em EPSG:4326**.
- **Invariante de compatibilidade**: ao carregar, reler como 4326 **sem reprojetar de novo** (comentário em L232–235 — reprojetar jogaria as feições fora e `geodesk:prj` não existe após reiniciar).
- Ordem de restauração: camadas → **`offlineTiles` antes do basemap** → `basemapId` → camada ativa → view animada 350 ms (ou `zoomToLayers`) → `setIsDirty(false)`.
- Fechamento com alterações pendentes: `App.tsx` intercepta `geodesk:request-close` → diálogo nativo `Salvar / Não Salvar / Cancelar` (`geodesk:confirm-save-before-close`).

## Checklist para novo formato

- [ ] Loader em `src/import/` com JSDoc PT e erro em pt-BR (`{ ok } | { error }` ou `throw` com mensagem clara).
- [ ] Os **5 pontos de registro** atualizados (+ `STARTUP_EXTENSIONS` nas 2 listas).
- [ ] `LayerSourceKind`/tipos novos em `src/types.ts`.
- [ ] Resultado passa por `addGeoJSONLayer` + `updateLayer` + `zoomToLayer` + `setStatus`.
- [ ] Funciona **sem rede** (ou avisa que precisa de internet, checando `online`).
- [ ] Teste: `node scripts/e2e-*.mjs` novo (seletor via `scripts/lib/ui.mjs`) + `npm run typecheck`.
- [ ] Se for exportador: usar `download.ts` e excluir campos internos da tabela.
