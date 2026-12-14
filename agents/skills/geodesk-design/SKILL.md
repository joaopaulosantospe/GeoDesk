---
name: GeoDesk Design
description: Use quando for criar ou alterar interface do GeoDesk (novos painéis, modais, botões, status bar, dark mode, ajustes visuais). Explica onde o estilo vive, tokens, convenções de classes, escala de z-index e checklist de verificação visual.
---

# GeoDesk — Design / UI

## Verdades fundamentais

- **Existe UM único arquivo de estilos**: `src/styles/global.css` (~3.400 linhas). Importado uma única vez em `src/main.tsx` (linha 5), **depois** de `ol/ol.css`.
- **Não existem** CSS Modules, styled-components, Emotion, Tailwind ou SCSS. Não introduza nenhum deles.
- Componentes **não importam CSS**. Eles só escrevem `className` (classes globais) e, pontualmente, `style={{...}}` inline.
- Tema **claro único** (`:root` linhas 1–43). **Não há dark mode** — qualquer tentativa exige refazer centenas de hex hardcoded; não tente só trocar o `:root`.
- Idioma: classes e comentários em kebab-case; conteúdo visível em **pt-BR**.

## Workflow para qualquer mudança visual

1. Localize a **família de classes** correspondente no `global.css` (use `references/mapa-global-css.md` como índice por seção).
2. Crie só o JSX em `src/components/<Nome>.tsx` — **sem** import de CSS.
3. Adicione as regras no `global.css` **no fim da seção da família** (ou em nova seção com cabeçalho `/* ====== TÍTULO ====== */`, como nas linhas 1850, 2518, 2661, 2775, 2995). O arquivo é "append-only por seções": regras novas vencem as antigas com mesma especificidade.
4. Nomeie em **kebab-case com prefixo da família** (`.layer-*`, `.menu-*`, `.toolbar-*`, `.status-*`, `.street-view-*`, `.premium-*`) + **modificadores como classes separadas**:
   ```tsx
   className={`painel-x ${ativo ? 'active' : ''} ${grande ? 'maximized' : ''}`}
   ```
5. Use **sempre tokens** `var(--...)` — evite hex novo. Inline `style` só para valores dinâmicos (largura de progresso, coordenadas de menu), referenciando tokens: `style={{ color: 'var(--pink)' }}`.
6. Ícones: **`lucide-react`**, tamanhos `size={13|14}` (menu/toolbar), `16|18` (botões), `28+` (vazios/erros). Cor **via classe/token**, não hex.
7. Verifique: `npm run typecheck` e `npm run build` (sem erros) + checar se toda classe usada existe (ver "Armadilhas").

## Tokens (global.css `:root`, linhas 1–43)

| Grupo | Tokens |
|---|---|
| Superfícies | `--bg-0 #f8fafc` (workspace) · `--bg-1 #ffffff` (painéis/modais) · `--bg-2 #f1f5f9` (cards/abas inativas) · `--bg-3 #e2e8f0` (hover) |
| Bordas | `--border` · `--border-soft` · `--border-strong` |
| Texto | `--text` · `--text-muted` · `--text-faint` |
| Acento | `--accent #2563eb` · `--accent-hover` · `--accent-2` · `--accent-subtle` · `--accent-border` |
| Feedback | `--green(-subtle)` · `--amber(-subtle)` · `--pink(-subtle)` (seleção cartográfica) · `--red(-subtle)` |
| Forma/sombra | `--radius 8px` · `--radius-sm 6px` · `--shadow-sm` · `--shadow` · `--shadow-lg` |
| Tipografia | `--font` (Segoe UI Variable) · `--font-mono` (JetBrains Mono) |

Base: `html/body/#root` com **`font-size: 13px`** e `overflow: hidden` (linhas 51–61). Inputs têm estilo global (71–90, `background:#ffffff`).

**Sem** tokens de espaçamento (4/6/8/10/12/14/16 px são fixos), sem breakpoints custom (só existe `@media (max-width: 720px)` na linha 1844), sem `@font-face` externo.

## Utilitários globais para reutilizar

`.btn` (+ `.primary`), `.btn-row`, `.icon-btn` (+ `.danger`), `.muted`, `.badge`, `.notice` (+ `.info|warn|error`), `.card`, `.field`/`.field-inline`/`.field-pair`, `.kv-table`, `.empty-state`, `.progress`, `.checkbox-row`, `.slider`, `.stat-box`/`.stats-grid`, `.spin`, `.modal-overlay`/`.modal`/`.modal-title`/`.modal-actions`.

## Padrões prontos (copie estes moldes)

- **Modal**: `.modal-overlay` + `.modal` + `.modal-title` + `.modal-actions`; overlay com `onClick={close}`, card com `stopPropagation`; largura via `style={{ maxWidth: 440 }}`. Referência: `ShortcutsModal.tsx`, `SaveAsDialog.tsx`.
- **Painel flutuante sobre o mapa**: molde `.street-view-panel`/`.region-select-panel` — `position: absolute`, `animation: fadeIn .2s ease`, escolha `z-index` na escala oficial. Referência: `StreetViewPanel.tsx` (100% classes, zero inline style).
- **Menu de contexto**: `.ctx-*` (z 900, posicional por `style={{left, top}}`).
- **Botão de estado na toolbar**: `className={`toolbar-btn ${tool === 'x' ? 'active' : ''}`}`.

## Escala de z-index (respeite — é mágica e frágil)

| z | Camada |
|---|---|
| 20 | top-bar · 50 header desktop |
| 500 | street-view · 600 region-select · 900 ctx-menu |
| 950 | `.modal-overlay` (modal genérico) |
| **1000** | popover de menu desktop (**fica ACIMA do modal de propósito**) |
| 99999 | overlay global de drag & drop |
| 10000 | `.update-notification-*` · 100000 `.premium-update-*` |

## Armadilhas conhecidas

1. **Classes usadas mas inexistentes**: `spin-slow` (`UpdateModal.tsx:125` — só existe `.spin`) e `header-popover-menu` (`AppHeader.tsx:321`). Se usar uma classe nova, confirme que ela existe no CSS.
2. **Componentes legados**: `AppHeader.tsx` e `MapFloatingToolbar.tsx` **não são montados** (o app usa `DesktopHeader`). Não use-os como referência.
3. **Hex hardcoded está por todo lado** — trocar um token do `:root` não atualiza tudo. Prefira tokens em código novo.
4. **`.workspace` não é positioned**: painéis `absolute` ancoram no viewport; não adicione `position:relative`/`overflow` nele sem reposicionar os painéis.
5. **`!important` pontuais** (linhas 285, 1607, 1626, 2140) — não copie sem necessidade.
6. **Pre-splash**: `index.html` linhas 7–52 e `public/splash.html` têm CSS próprio (fundo `#0a0c10`); mexa só se for no splash.
7. React: número em `style` vira px automaticamente.

## Checklist antes de entregar

- [ ] Nenhum import de CSS novo; nenhum pacote de estilização instalado.
- [ ] Classes em kebab-case, prefixadas pela família, modificadores como classes separadas.
- [ ] Cores/fontes/raios via `var(--token)`; hex novo só com justificativa.
- [ ] Toda classe usada no JSX existe no `global.css`.
- [ ] `z-index` novo encaixado na escala (nada entre 950–1000 a não ser popover de menu).
- [ ] `npm run typecheck` e `npm run build` passam.
- [ ] Teste visual: `npm run dev` → verificar estados (hover, ativo, offline, modal aberto).
