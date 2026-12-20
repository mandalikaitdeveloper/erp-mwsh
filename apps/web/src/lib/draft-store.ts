// Form entries that stay on this device after a close or a reload. IndexedDB can hold files, and Web Storage cannot.
// Never put a token, a key, or a permission in a draft (FS02): each script of the page can read it.

const DATABASE = "erp-form-drafts";
const STORE = "drafts";
export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

type StoredDraft = { key: string; saved_at: number; value: unknown };
/** `available` is false when this browser keeps no drafts, for example in a private window. */
export type DraftRead<T> = { available: boolean; value: T | null };

const answerOf = <T>(request: IDBRequest<T>): Promise<T> => new Promise((resolve, reject) => {
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error ?? new Error("IndexedDB request failed"));
});

function openDatabase(): Promise<IDBDatabase> {
  const request = indexedDB.open(DATABASE, 1);
  request.onupgradeneeded = () => { request.result.createObjectStore(STORE, { keyPath: "key" }); };
  return answerOf(request);
}

/** Runs one request on the store, and waits until its transaction is complete. */
async function withStore<T>(mode: IDBTransactionMode, run: (store: IDBObjectStore) => Promise<T>): Promise<T> {
  const database = await openDatabase();
  try {
    const transaction = database.transaction(STORE, mode);
    const done = new Promise<void>((resolve, reject) => {
      transaction.oncomplete = () => resolve();
      transaction.onabort = () => reject(transaction.error ?? new Error("IndexedDB transaction aborted"));
    });
    const [result] = await Promise.all([run(transaction.objectStore(STORE)), done]);
    return result;
  } finally {
    database.close();
  }
}

const isExpired = (savedAt: number): boolean => Date.now() - savedAt > DRAFT_MAX_AGE_MS;

/** Reads one draft and removes the expired ones. `parse` gives null for a value that the form no longer understands. */
export async function readDraft<T>(key: string, parse: (value: unknown) => T | null): Promise<DraftRead<T>> {
  try {
    const drafts = await withStore("readwrite", async (store) => {
      const all = await answerOf(store.getAll() as IDBRequest<StoredDraft[]>);
      for (const draft of all) if (isExpired(draft.saved_at)) store.delete(draft.key);
      return all;
    });
    const draft = drafts.find((entry) => entry.key === key && !isExpired(entry.saved_at));
    return { available: true, value: draft ? parse(draft.value) : null };
  } catch {
    return { available: false, value: null };
  }
}

/** False when the browser refused the draft, for example because the disk is full. */
export async function writeDraft(key: string, value: object): Promise<boolean> {
  try {
    await withStore("readwrite", (store) => answerOf(store.put({ key, saved_at: Date.now(), value } satisfies StoredDraft)));
    return true;
  } catch {
    return false;
  }
}

export async function removeDraft(key: string): Promise<boolean> {
  try {
    await withStore("readwrite", (store) => answerOf(store.delete(key)));
    return true;
  } catch {
    return false;
  }
}
