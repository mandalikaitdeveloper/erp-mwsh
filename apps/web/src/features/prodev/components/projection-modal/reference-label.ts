/** "R100-HOL · SERENITY 100": members of one reference group can share a name, so the code comes first (AC28). */
export const referenceOptionLabel = (fg: { fg_code: string | null; fg_name: string }): string =>
    fg.fg_code ? `${fg.fg_code} · ${fg.fg_name}` : fg.fg_name;
