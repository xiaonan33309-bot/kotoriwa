import { readerMode } from './reader';
export const appleProduct = 'app.kotoriwa.ios.membership.month';
export type Prepared = { productId: string; appAccountToken: string; period: string };
export type Delivery = { status: 'signed'; transactionId: string; signedTransaction: string };
export type StoreResult = Delivery | { status: 'pending' | 'cancelled' };
type Handler = { postMessage: (body: Record<string, string>) => Promise<unknown> };
type Host = { webkit?: { messageHandlers?: { kotoriwaStore?: Handler } } };
export function appleHost() {
  if (readerMode || typeof window === 'undefined') return;
  return (window as Host).webkit?.messageHandlers?.kotoriwaStore;
}
export function appleEnabled() {
  return typeof appleHost()?.postMessage === 'function';
}
export function appleStore(host = appleHost()) {
  async function send(body: Record<string, string>) {
    if (!host) throw Error('UNAVAILABLE');
    try {
      return await host.postMessage(body);
    } catch {
      throw Error('STORE');
    }
  }
  function delivery(raw: unknown): Delivery {
    const o = raw as Delivery;
    if (
      o?.status !== 'signed' ||
      typeof o.transactionId !== 'string' ||
      !/^\d{1,30}$/.test(o.transactionId) ||
      typeof o.signedTransaction !== 'string' ||
      !o.signedTransaction ||
      o.signedTransaction.length > 14500
    )
      throw Error('TRANSACTION');
    return o;
  }
  return {
    available: !!host,
    async buy(p: Prepared): Promise<StoreResult> {
      if (p.productId !== appleProduct || !/^[0-9a-f-]{36}$/i.test(p.appAccountToken))
        throw Error('TRANSACTION');
      const result = (await send({
        action: 'buy',
        productId: p.productId,
        appAccountToken: p.appAccountToken,
      })) as StoreResult;
      if (result?.status === 'cancelled' || result?.status === 'pending') return result;
      return delivery(result);
    },
    async recover(explicit: boolean) {
      const r = (await send({ action: explicit ? 'restore' : 'recover' })) as { items: unknown[] };
      if (!Array.isArray(r?.items) || r.items.length > 8) throw Error('TRANSACTION');
      return r.items.map(delivery);
    },
    async finish(transactionId: string) {
      const r = (await send({ action: 'finish', transactionId })) as { status: string };
      if (r?.status !== 'finished') throw Error('STORE');
    },
  };
}
