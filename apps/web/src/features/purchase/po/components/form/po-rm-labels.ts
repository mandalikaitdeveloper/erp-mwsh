import { createContext } from "react";

/** Names of the materials chosen in the line editors, by slug. The summary and the stale-draft review read it. */
export const RmLabelsContext = createContext<Map<string, string> | null>(null);

export const toLabelMap = (options: readonly { value: string; label: string }[]): Record<string, string> =>
    Object.fromEntries(options.map((option) => [option.value, option.label]));
