/**
 * Motor SQLite em WebAssembly (sql.js) compartilhado por todos os leitores
 * de banco SQLite do app — GeoPackage (`.gpkg`) e MBTiles (`.mbtiles`).
 *
 * Carregado de forma preguiçosa: o WASM só é inicializado quando o usuário
 * abre um desses arquivos, para não pesar na abertura do aplicativo. Como é
 * um único `Promise` de módulo, todos os consumidores compartilham a mesma
 * instância (o `sql-wasm-inline.js` embute o WASM, ou seja, não faz nenhuma
 * requisição de rede — funciona offline).
 */
export type SqlJs = Awaited<ReturnType<typeof import('sql.js/dist/sql-wasm-inline.js').default>>;
export type SqlDatabase = InstanceType<SqlJs['Database']>;
export type SqlValue = string | number | Uint8Array | null;

let sqlEngine: Promise<SqlJs> | null = null;

export function getSqlEngine(): Promise<SqlJs> {
  if (!sqlEngine) {
    sqlEngine = import('sql.js/dist/sql-wasm-inline.js').then((module) => module.default());
  }
  return sqlEngine;
}
