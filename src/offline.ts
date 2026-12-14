/**
 * offline.ts — detecção de conectividade (modo offline).
 *
 * O GeoDesk precisa continuar utilizável sem internet: os dados do usuário
 * (SHP, GPKG, GeoJSON, projetos) são locais, e o app já embute um mapa base
 * vetorial ("Claro"/"Escuro") desenhado a partir dos GeoJSON empacotados.
 *
 * Este módulo mantém `store.online` em dia com o navegador e notifica a
 * aplicação para que ela possa:
 *   - trocar o mapa base online pelo mapa vetorial local;
 *   - bloquear Street View, ArcGIS REST e verificação de atualização;
 *   - exibir o indicador "Sem conexão" na barra de status.
 *
 * A restauração do mapa base online acontece automaticamente quando a
 * conexão volta — a preferência do usuário (`store.basemapId`) nunca é
 * alterada pelo modo offline, apenas o que é exibido no mapa.
 */

import { useAppStore } from './store';

/** `true` quando o sistema reporta conexão ativa. */
export function isOnline(): boolean {
  if (typeof navigator === 'undefined') return true;
  return navigator.onLine !== false;
}

/** Sincroniza o store com o navegador e devolve o estado resultante. */
export function syncOnlineState(): boolean {
  const online = isOnline();
  const store = useAppStore.getState();
  if (store.online !== online) store.setOnline(online);
  return online;
}

export type ConnectivityChange = (online: boolean, initial: boolean) => void;

/**
 * Assina os eventos `online`/`offline` da janela e mantém o store sincronizado.
 *
 * `onChange` recebe o novo estado; `initial` é `true` apenas na primeira
 * chamada, para que o chamador possa evitar soprar mensagens de status na
 * abertura normal do app.
 *
 * Retorna a função de cancelamento da assinatura.
 */
export function startConnectivityWatcher(onChange: ConnectivityChange): () => void {
  let initial = true;

  const handle = () => {
    const online = syncOnlineState();
    try {
      onChange(online, initial);
    } finally {
      initial = false;
    }
  };

  window.addEventListener('online', handle);
  window.addEventListener('offline', handle);
  handle();

  return () => {
    window.removeEventListener('online', handle);
    window.removeEventListener('offline', handle);
  };
}
