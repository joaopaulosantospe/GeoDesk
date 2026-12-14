---
name: GeoDesk Visão Geral
description: Use para tarefas gerais no GeoDesk: entender a arquitetura, achar onde mexer, rodar/simular o app, boot do Electron (splash, instância única, associações, fechamento com alterações pendentes), scripts disponíveis e comandos de verificação. Ponto de entrada que aponta a skill certa.
---

# GeoDesk — Visão Geral do Sistema

**GeoDesk** = estação de trabalho geoespacial desktop (pt-BR): Electron 33 + Vite 6 + React 18 + TypeScript strict + Zustand + OpenLayers 10 + Turf, empacotado com electron-builder (NSIS, per-user) e atualizado pelo GitHub Releases.

## Escolha a skill certa

| Tarefa | Skill |
|---|---|
| Estilo, tokens, modal, painel, dark mode | **geodesk-design** |
| Nova feature, IPC, store, componentes, convenções TS | **geodesk-coding** |
| Mapa base, cache de tiles, offline, `.mbtiles` | **geodesk-map-offline** |
| Novo formato de import/export, projeto `.geodesk` | **geodesk-formats** |
| Bump de versão, notas, publicar release, updater | **geodesk-release** |

## Camada por camada

```
Renderer (TS/ESM, React)          src/            ← store único useAppStore
  ↕ contextBridge                  electron/preload.cjs   (window.geodeskDisk / geodeskUpdate)
Processo principal (CommonJS)     electron/main.cjs      (IPC geodesk:*, janelas, updater, fs)
  ↕ NSIS/registry                  installer.iss · electron/registerAssoc.cjs
Sistema                            associações .shp/.geodesk/…, userData (tile-cache, projetos)
```

## Boot do Electron (`electron/main.cjs`)

1. Guard `ELECTRON_RUN_AS_NODE` (L1–16) → `registerFileAssociations(app)` (L796, só Windows, só regrava se mudou) → **splash** (`createSplashWindow`, 508×392, frameless, versão via `?v=`) → `createWindow` (1480×920, `titleBarStyle: 'hidden'`, `show:false` até `geodesk:splash-done`, **rede de segurança de 8 s**).
2. **Instância única**: `requestSingleInstanceLock` — segundo duplo-clique não abre janela nova; foca e manda `geodesk:open-file`.
3. **Arquivo na inicialização**: `STARTUP_EXTENSIONS` (L631) `.shp .geojson .json .gpkg .qgs .qgz .mxd .geodesk` → renderer `openStartupFile()`.
4. **Fechamento**: X/Alt+F4 → `geodesk:request-close` → `App.tsx` checa `isDirty` → diálogo nativo `Salvar / Não Salvar / Cancelar` (`geodesk:confirm-save-before-close`); `geodesk:force-close` é a saída de emergência.
5. Segurança: `contextIsolation: true`, `nodeIntegration: false`, `sandbox: true`.

## Comandos

```bash
npm run dev          # vite (127.0.0.1:5173, strictPort) + electron
npm start             # build + electron
npm run typecheck     # tsc --noEmit  (obrigatório)
npm run build         # vite build → dist/
npm run dist:win      # instalador local sem publicar
npm run release:win   # build + tag + publicação (ver skill geodesk-release)
node scripts/e2e.mjs  # suíte E2E (Playwright + Electron)
```

Não existe `npm test`/Jest — testes são `scripts/e2e-*.mjs` e `scripts/diag-*.mjs`, com seletores centralizados em **`scripts/lib/ui.mjs`**.

## Mapa dos diretórios

| Caminho | Conteúdo |
|---|---|
| `src/App.tsx` | raiz: mapa, watchers, layout |
| `src/store.ts` | store Zustand único (`useAppStore`) + `uid`, `nextLayerStyle` |
| `src/types.ts` · `src/types/*.d.ts` | domínio + tipagem das APIs do preload |
| `src/components/` | UI (o menu real é `DesktopHeader`; `AppHeader`/`MapFloatingToolbar` são **legado**) |
| `src/analysis/` · `src/import/` · `src/export/` · `src/map/` · `src/edit/` | geoprocessamento, loaders, exportadores, OpenLayers, edição |
| `src/offline.ts` · `src/labels.ts` | conectividade · rótulos |
| `src/styles/global.css` | **único** CSS |
| `electron/` | main, preload, registerAssoc, splash-preload |
| `public/` | `version.json`, `samples/` (países/estados = mapa vetorial offline), `splash.html` |
| `scripts/` | e2e/diag/release e libs (`lib/ui.mjs`) |

## Scripts úteis

- **`e2e.mjs`**: 12 verificações (amostras, atributos, identificar, medir, buffer, relatório, basemaps, shapefile+`.dbf` do disco, **modo offline**, console errors).
- **`release-win.mjs`**: publicação (ver skill `geodesk-release`).
- **`diag-atualizacao.mjs`**: servidor local + `GEODESK_UPDATE_URL` testando o modal de atualização.
- Demais `diag-*.mjs`: diagnóstico pontual (splash, buffer, gpkg, rótulos, menus…).

## Convenções em uma linha (detalhe nas skills de tema)

- IPC `geodesk:*` só via `preload.cjs` (`window.geodeskDisk`/`geodeskUpdate`, sempre com guard — o app também roda no navegador).
- Estado global só no `useAppStore`, seletor por linha, mutação imutável, `setStatus` após toda ação.
- Comentários JSDoc em **português**, mensagens de erro em pt-BR.
- CSS global kebab-case com tokens `var(--...)`; sem CSS Modules.
- Camadas de mapa só via `addGeoJSONLayer`; offline-aware em toda feature de rede.
- Verificação final sempre: `npm run typecheck` + `npm run build` (+ `node scripts/e2e.mjs` quando afeta fluxo).
