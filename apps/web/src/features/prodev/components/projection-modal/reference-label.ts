/** "R100-HOL · SERENITY 100": items of one reference group can share a name, so the SKU comes first (DS-G02). */
export const referenceOptionLabel = (item: { sku: string | null; name: string }): string =>
    item.sku ? `${item.sku} · ${item.name}` : item.name;
