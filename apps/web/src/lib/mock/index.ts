import { useState, useCallback } from "react";

// ─── Master data for pickers ─────────────────────────────────────────────────

export const MOCK_FG_PRODUCTS = [
    { id: 1, code: "RSKF-001-60ML", name: "Rosé Skincare Face Serum 60ml" },
    { id: 2, code: "RSKF-002-30ML", name: "Rosé Skincare Toner 30ml" },
    { id: 3, code: "RSKF-003-15ML", name: "Rosé Skincare Eye Cream 15ml" },
    { id: 4, code: "RSKF-004-50ML", name: "Rosé Skincare Moisturizer 50ml" },
    { id: 5, code: "RSKF-005-100ML", name: "Rosé Skincare Body Lotion 100ml" },
    { id: 6, code: "RSKF-006-20ML", name: "Rosé Skincare Lip Serum 20ml" },
];

export const MOCK_FG_WAREHOUSES = [
    { id: 1, code: "WH_FG_MAIN", name: "Gudang FG Utama", type: "FINISH_GOODS" as const },
    { id: 2, code: "WH_FG_2", name: "Gudang FG Cadangan", type: "FINISH_GOODS" as const },
    { id: 3, code: "WH_FG_SURABAYA", name: "Gudang FG Surabaya", type: "FINISH_GOODS" as const },
];

export const MOCK_RM_WAREHOUSES = [
    { id: 4, code: "WH_RM_MAIN", name: "Gudang RM Utama", type: "RAW_MATERIAL" as const },
    { id: 5, code: "WH_RM_2", name: "Gudang RM Cadangan", type: "RAW_MATERIAL" as const },
];

export const MOCK_ALL_WAREHOUSES = [...MOCK_FG_WAREHOUSES, ...MOCK_RM_WAREHOUSES];

export const MOCK_OUTLETS = [
    { id: 1, code: "OTL_JAKARTA_1", name: "Toko Jakarta Pusat", type: "RETAIL" as const },
    { id: 2, code: "OTL_BANDUNG_1", name: "Toko Bandung Dago", type: "RETAIL" as const },
    { id: 3, code: "OTL_SURABAYA_1", name: "Toko Surabaya Raya", type: "RETAIL" as const },
    { id: 4, code: "OTL_ONLINE_1", name: "Online Store", type: "ONLINE" as const },
    { id: 5, code: "OTL_POPUP_1", name: "Pop-up Mall Central Park", type: "POPUP" as const },
];

// ─── String ID generator ─────────────────────────────────────────────────────

export function genId(): string {
    return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

// ─── Ref-no generator ────────────────────────────────────────────────────────

export function nextRefNo(prefix: string, items: { ref_no: string }[]): string {
    const year = new Date().getFullYear();
    const max = items.reduce((n, item) => {
        const parts = item.ref_no.split("-");
        return Math.max(n, parseInt(parts[parts.length - 1] ?? "0") || 0);
    }, 0);
    return `${prefix}-${year}-${String(max + 1).padStart(4, "0")}`;
}

// ─── localStorage store hook ─────────────────────────────────────────────────

export function useLocalStore<T extends { id: number }>(key: string, initial: T[]) {
    const storageKey = `mock_store_${key}`;

    const [items, setItemsRaw] = useState<T[]>(() => {
        try {
            const raw = localStorage.getItem(storageKey);
            if (!raw) return initial;
            // Revive Date strings back to Date objects
            return JSON.parse(raw, (_k, v) => {
                if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v)) return new Date(v);
                return v;
            });
        } catch {
            return initial;
        }
    });

    const persist = useCallback((data: T[]) => {
        setItemsRaw(data);
        try { localStorage.setItem(storageKey, JSON.stringify(data)); } catch { /* quota */ }
    }, [storageKey]);

    const create = useCallback((item: Omit<T, "id">): T => {
        const nextId = items.length > 0 ? Math.max(...items.map((i) => i.id)) + 1 : 1;
        const newItem = { ...item, id: nextId } as T;
        persist([newItem, ...items]);
        return newItem;
    }, [items, persist]);

    const update = useCallback((id: number, changes: Partial<T>) => {
        persist(items.map((i) => (i.id === id ? { ...i, ...changes } : i)));
    }, [items, persist]);

    const remove = useCallback((id: number) => {
        persist(items.filter((i) => i.id !== id));
    }, [items, persist]);

    const reset = useCallback(() => {
        persist(initial);
    }, [initial, persist]);

    return { items, create, update, remove, reset };
}
