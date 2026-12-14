import { createContext } from "react";

/** Names of the items chosen in the line editors, by item id ("SKU - name"). The summary and the stale-draft review read it. */
export const ItemLabelsContext = createContext<Map<string, string> | null>(null);

export const itemLabel = (item: { sku: string; name: string }): string => [item.sku, item.name].filter(Boolean).join(" - ");

export const toLabelMap = (options: readonly { value: string; label: string }[]): Record<string, string> =>
    Object.fromEntries(options.map((option) => [option.value, option.label]));
