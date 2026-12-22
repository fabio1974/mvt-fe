import { activityIds, leftovers, purge } from './fixtures';

/** Apaga tudo o que a bateria criou e confere que não sobrou nada. STOREREAL_KEEP=1 deixa os dados (para investigar). */
export default async function globalTeardown() {
  if (process.env.STOREREAL_KEEP === '1') {
    console.log('STOREREAL_KEEP=1: dados pw.* mantidos no banco local.');
    return;
  }
  const ids = activityIds();
  purge();
  const left = leftovers(ids);
  const dirty = Object.entries(left).filter(([, n]) => n > 0);
  console.log(`LIMPEZA pw.*: ${ids.deliveries.length} entregas e ${ids.payments.length} pagamentos apagados; sobras: ${dirty.length ? JSON.stringify(Object.fromEntries(dirty)) : 'nenhuma'}`);
  if (dirty.length) throw new Error(`Sobrou dado de teste: ${JSON.stringify(Object.fromEntries(dirty))}`);
}
