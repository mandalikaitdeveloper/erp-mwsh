/** Display product capacity independently of its stock unit (UOM). */
export function formatProductSize(size: number | string | null | undefined): string {
    if (size == null) return "—";
    const value = String(size).trim();
    if (value === "" || value === "—") return "—";
    return `${value.replace(/\s*ml$/i, "").trim()} ml`;
}
