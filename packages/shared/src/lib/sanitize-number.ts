export function sanitizeNumber(val: unknown): unknown {
  if (val === "" || val === null || val === undefined) return undefined;
  if (typeof val === "number") return val;
  if (typeof val === "string") {
    const cleaned = val.replace(/[,\s]/g, "").trim();
    if (cleaned === "") return undefined;
    const num = Number(cleaned);
    return Number.isNaN(num) ? undefined : num;
  }
  return val;
}
