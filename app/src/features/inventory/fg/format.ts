/**
 * FG type yang konvensi tampilan size-nya selalu dalam mililiter.
 * Domain rule: variant produk parfum + glass-woman packaging.
 * Type lain (e.g., generic packaging) -> size ditampilkan polos (number).
 *
 * Match case-insensitive: uppercase + trim sebelum lookup.
 */
export const ML_BASED_FG_TYPES = [
    "DISPLAY PARFUM",
    "DISPLAY EDP",
    "DISPLAY TESTER EDP",
    "DISPLAY TESTER PARFUM",
    "BOTOL",
    "GIFT SET BOX",
    "EDP",
    "PARFUM",
    "LEATHER",
    "GLITTER",
    "ATOMIZER",
    "GLASS WOMAN",
    "GLASS MAN",
] as const;

const ML_SET = new Set<string>(ML_BASED_FG_TYPES);

/**
 * Format size FG untuk display.
 * - Kalau type matches ML_BASED_FG_TYPES (case-insensitive) -> `${size} ML`
 * - Kalau type tidak match -> `${size}` (number polos)
 * - Kalau size null/undefined -> "—"
 */
export function formatFGSize(
    size: number | null | undefined,
    typeName: string | null | undefined,
): string {
    if (size == null) return "—";
    const key = (typeName ?? "").trim().toUpperCase();
    return ML_SET.has(key) ? `${size} ML` : String(size);
}
