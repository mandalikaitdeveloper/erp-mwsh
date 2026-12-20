// The part of IndexedDB that lib/draft-store.ts uses. jsdom has none. Values are cloned, as the browser clones them.
type Row = { key: string };
type Pending<T> = { result: T; error: null; onsuccess: (() => void) | null; onerror: (() => void) | null; onupgradeneeded: (() => void) | null };

export function fakeIndexedDB() {
  const rows = new Map<string, Row>();
  const refusal: { error: Error | null } = { error: null };
  const later = <T>(result: T): Pending<T> => {
    const request: Pending<T> = { result, error: null, onsuccess: null, onerror: null, onupgradeneeded: null };
    queueMicrotask(() => { (refusal.error ? request.onerror : request.onsuccess)?.(); });
    return request;
  };
  const store = {
    getAll: () => later([...rows.values()]),
    put: (row: Row) => {
      if (!refusal.error) rows.set(row.key, { ...row });
      return later(row.key);
    },
    delete: (key: string) => {
      rows.delete(key);
      return later(undefined);
    },
  };
  const database = {
    createObjectStore: () => store,
    close: () => undefined,
    transaction: () => {
      const transaction: { objectStore: () => typeof store; oncomplete: (() => void) | null; onabort: (() => void) | null; error: null } = {
        objectStore: () => store, oncomplete: null, onabort: null, error: null,
      };
      setTimeout(() => { transaction.oncomplete?.(); }, 0);
      return transaction;
    },
  };
  return { rows, refusal, factory: { open: () => later(database) } };
}
