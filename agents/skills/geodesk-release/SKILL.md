---
name: GeoDesk Release & Atualizações
description: Use para publicar nova versão do GeoDesk ou mexer no sistema de atualização automática (bump de versão, notas de release, version.json, electron-updater, latest.yml, npm run release:win, diagnósticos do updater).
---

# GeoDesk — Release e Atualizações

## Fonte única de verdade

**`package.json` → `version`** define a versão do build, da tag (`v<versão>`), do instalador e do updater. Nada de versão hardcoded em HTML (o splash lê `?v=`).

Para cada release, **3 lugares devem espelhar a versão/notas**:

| Arquivo | Consumido por |
|---|---|
| `package.json` `version` | electron-builder (instalador, `latest.yml`), tag da release |
| `public/version.json` (`version`, `url`, `notes`, `releasedAt`) | manifesto em **dev** (`Ajuda > Verificar Atualizações` fora do app empacotado) |
| `scripts/release-win.mjs` (array `notes`) | **corpo da release no GitHub** = notas exibidas no modal em **produção** (via `releaseNotes` do electron-updater) |

`README.md` e o modal (`UpdateModal`) são derivados — atualize o README quando a release tiver features novas.

## Formato das notas (afeta o modal!)

`src/components/UpdateModal.tsx` → `getHighlights()`:
- quebra em **linhas** (`\n`), descarta linhas que começam com `##`;
- cada linha vira `Título: descrição` — split no **primeiro `: `**;
- portanto escreva bullets como **`• Título curto: descrição`** (sem `:` no título);
- sem notas → fallback genérico "Melhorias e correções".

## Fluxo de uma release nova

1. **Incrementar versão** em `package.json` (`x.y.z`, semântico).
2. **Atualizar `public/version.json`**: `version`, `url` do instalador (`.../releases/download/v<x.y.z>/GeoDesk_Instalador_v<x.y.z>.exe`), `notes` (bullets `\n` separados), `releasedAt` (`AAAA-MM-DD`).
3. **Atualizar as notas** em `scripts/release-win.mjs` (array `notes`) — espelho do item 2.
4. **README** (opcional): seção de features novas.
5. **Verificação**:
   ```bash
   npm run typecheck     # limpo
   npm run build         # ok
   node scripts/e2e.mjs  # regressão (12 verificações, inclui offline)
   # JSON válido e sem chaves duplicadas nos dois arquivos acima
   ```
6. **Publicar**: `npm run release:win`
   - exige **`gh auth login`** (repo `joaopaulosantospe/geodesk-updates`);
   - cria a tag `v<versão>` se não existir (repo de releases é separado);
   - `npx electron-builder --win --publish never`;
   - valida os **3 assets** em `dist-builder/`: `GeoDesk_Instalador_v<x>.exe`, `.blockmap`, `latest.yml`;
   - `gh release create` (ou `upload --clobber` se a tag já tiver release) e confere `assets.length === 3`.
7. **Pós**: conferir `gh release view v<x> --repo joaopaulosantospe/geodesk-updates` (corpo com as notas + 3 assets) e `latest.yml` com `version:` correto.

> Por que manual: `electron-builder --publish always` pode criar dois publishers em paralelo → release dividida e clientes com `404 .../latest.yml`.

## Como o app detecta atualização

- **App instalado**: `electron-updater` → `latest.yml` da release no GitHub (`electron/main.cjs` L380–613; repo fixo `GITHUB_REPO`); `autoDownload`/`autoInstallOnAppQuit` = false; download interno (`geodesk:download-update`) e `quitAndInstall(false, true)` (`geodesk:install-update`).
- **Dev**: manifesto `version.json` (GitHub API ou local), com **`GEODESK_UPDATE_URL`** sobrescrevendo a origem e timeout de 8 s (`AbortController`).
- UI: `UpdateNotification` (checa 3 s após montar, só com `online`) + `UpdateModal` + menu `Ajuda > Verificar Atualizações` (bloqueado com aviso quando offline).
- Diagnóstico automatizado: **`node scripts/diag-atualizacao.mjs`** sobe um servidor local com `version.json` e testa os cenários (nova versão, igual, manifesto inválido).

## Ambiente Windows (peculiaridades desta máquina)

- **Kaspersky intercepta HTTPS**: o Node não confia na CA dele (`SELF_SIGNED_CERT_IN_CHAIN` quebra `electron-builder`/`npm`). Solução já aplicada e **persistente**: `NODE_EXTRA_CA_CERTS = C:\Users\CENEGED\.geodesk\kaspersky-root.pem` (variável de usuário). Se um shell antigo falhar, abra um terminal **novo**.
- `dist/` e `dist-builder/` são artefatos gerados (não editar à mão): `dist/version.json` é cópia de `public/version.json` feita pelo build.
- Sem certificado de assinatura: o instalador é publicado **sem assinatura** ("signing is skipped" é esperado).

## Checklist antes de publicar

- [ ] Versão incrementada só no `package.json` (sem resíduos da anterior — grep `1.4.x` antigo).
- [ ] `public/version.json` coerente (mesma versão, URL do instalador, `releasedAt` válido).
- [ ] Notas espelhadas em `version.json` **e** `release-win.mjs`, em formato `• Título: descrição`.
- [ ] `typecheck` + `build` + `e2e` verdes.
- [ ] `gh auth status` autenticado.
- [ ] Pós-release: 3 assets + corpo da release conferidos.
